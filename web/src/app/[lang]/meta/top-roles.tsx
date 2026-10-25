import Image from "next/image";
import Link from "next/link";
import type { Locale } from "@/i18n/config";
import { getDictionary, rich } from "@/i18n/dictionaries";
import type { Position, Roles } from "@/lib/api";
import { filterHref, type Filters } from "@/lib/filters";
import {
  bracketLabel,
  getFormat,
  heroImage,
  heroSlug,
  scoreLabel,
} from "@/lib/format";

// the first tab (all roles) gets its name from the dictionary
const ROLES: { value?: Position; label?: string }[] = [
  {},
  { value: 1, label: "Carry" },
  { value: 2, label: "Mid" },
  { value: 3, label: "Offlane" },
  { value: 4, label: "Support" },
  { value: 5, label: "Hard Support" },
];
const SHOWN = 6;

/** Top heroes by role (STRATZ data), like the Dota2ProTracker meta page */
export function TopRoles({
  lang,
  filters,
  roles,
}: {
  lang: Locale;
  filters: Filters;
  roles: Roles | null;
}) {
  const dictionary = getDictionary(lang);
  const t = dictionary.topRoles;
  const { integer, percent, shortDay } = getFormat(lang);
  return (
    <section className="top-roles">
      <div className="role-tabs" role="tablist" aria-label={t.role}>
        {ROLES.map((role) => (
          <Link
            key={role.value ?? "all"}
            href={filterHref(`/${lang}/meta`, filters, { role: role.value })}
            role="tab"
            aria-selected={role.value === filters.role}
            scroll={false}
          >
            {role.label ?? t.all}
          </Link>
        ))}
      </div>
      <h2 className="section-title">{t.title}</h2>
      {!roles?.available ? (
        <p className="notice">{t.unavailable}</p>
      ) : roles.heroes.length === 0 ? (
        <p className="notice">{t.noMatches}</p>
      ) : (
        <>
          <div className="role-cards">
            {roles.heroes
              // the best heroes of the role by score, from the highest win rate
              .slice(0, SHOWN)
              .sort((a, b) => b.winRate - a.winRate)
              .map((hero) => (
                <Link
                  key={hero.id}
                  href={`/${lang}/heroes/${heroSlug(hero.name)}`}
                  className="role-card"
                >
                  <Image
                    src={heroImage(hero.name)}
                    alt=""
                    width={64}
                    height={36}
                  />
                  <div className="role-card-body">
                    <div className="role-card-name">{hero.localizedName}</div>
                    <div className="role-card-stats">
                      <span>{integer(hero.matches)}</span>
                      <span className={hero.winRate >= 0.5 ? "good" : "bad"}>
                        {percent(hero.winRate)}
                      </span>
                    </div>
                    <div className="role-card-score">
                      <span className={`tier tier-${hero.tier}`}>
                        {hero.tier}
                      </span>
                      <strong>{scoreLabel(hero.score)}</strong>
                      <small>/100</small>
                    </div>
                  </div>
                </Link>
              ))}
          </div>
          <p className="hint">
            {rich(t.hint, {
              matches: integer(roles.matches),
              bracket: bracketLabel(dictionary.format, filters.bracket),
              day: roles.day ? shortDay(roles.day) : "–",
              shown: SHOWN,
              stratz: (
                <a href="https://stratz.com" target="_blank" rel="noreferrer">
                  STRATZ
                </a>
              ),
            })}
          </p>
        </>
      )}
    </section>
  );
}
