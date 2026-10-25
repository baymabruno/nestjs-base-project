import Image from "next/image";
import Link from "next/link";
import type { Locale } from "@/i18n/config";
import { fill, getDictionary } from "@/i18n/dictionaries";
import type { HeroRoles, Position, RoleTotals } from "@/lib/api";
import { filterHref, type Filters } from "@/lib/filters";
import {
  bracketLabel,
  getFormat,
  heroImage,
  scoreLabel,
  type Format,
} from "@/lib/format";

export const ROLE_NAMES = [
  "Carry",
  "Mid",
  "Offlane",
  "Support",
  "Hard Support",
];

function Totals({
  totals,
  format: { integer, percent },
}: {
  totals: RoleTotals;
  format: Format;
}) {
  return (
    <div className="role-numbers">
      <span
        className={
          totals.winRate !== null && totals.winRate >= 0.5 ? "good" : "bad"
        }
      >
        {percent(totals.winRate)}
      </span>
      <span className="role-matches">{integer(totals.matches)}</span>
    </div>
  );
}

/**
 * Header of the hero page: the hero in every role, like the Dota2ProTracker
 * hero page (STRATZ data, ranked Divine and Immortal matches). Each role is a
 * link that shows the page for that role; the most played one is the default.
 */
export function RolesBar({
  lang,
  name,
  localizedName,
  roles,
  path,
  filters,
  selected,
}: {
  lang: Locale;
  name: string;
  localizedName: string;
  roles: HeroRoles;
  path: string;
  filters: Filters;
  /** the role shown (empty: all roles) */
  selected: Position | undefined;
}) {
  const dictionary = getDictionary(lang);
  const t = dictionary.rolesBar;
  const format = getFormat(lang);
  const bracket = bracketLabel(dictionary.format, filters.bracket);
  const column = (role: Position | undefined, popular: boolean) => {
    const current = role === selected;
    return {
      // all roles go in the URL, as the default of the page is a role
      href: filterHref(path, filters, { role, allRoles: !role || undefined }),
      scroll: false,
      className: `role-column${popular ? " role-popular" : ""}${current ? " role-selected" : ""}`,
      "aria-current": current ? ("page" as const) : undefined,
    };
  };
  return (
    <div className="roles-bar">
      <div className="roles-bar-hero">
        <Image src={heroImage(name)} alt="" width={128} height={72} priority />
        <div>
          <h1>{localizedName}</h1>
          <p className="muted">
            {roles.day
              ? fill(t.day, { day: format.shortDay(roles.day) })
              : t.lastDay}{" "}
            ·{" "}
            {bracket}
          </p>
        </div>
      </div>
      <nav className="roles-bar-roles" aria-label={t.role}>
        <Link {...column(undefined, false)}>
          <div className="role-name">{t.all}</div>
          <Totals totals={roles.all} format={format} />
        </Link>
        {roles.positions.map((role) => {
          const popular = role.position === roles.mostPlayed;
          return (
            <Link
              key={role.position}
              {...column(role.position, popular)}
              title={fill(t.share, { share: format.percent(role.share) })}
            >
              {popular && <div className="role-badge">{t.mostPlayed}</div>}
              <div className="role-name">{ROLE_NAMES[role.position - 1]}</div>
              <Totals totals={role} format={format} />
              {role.score !== null && (
                <div className="role-score">
                  <span className={`tier tier-${role.tier}`}>{role.tier}</span>
                  <strong>{scoreLabel(role.score)}</strong>
                  <small>/100</small>
                </div>
              )}
              <div className="role-share" aria-hidden="true">
                <span style={{ width: `${Math.round(role.share * 100)}%` }} />
              </div>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
