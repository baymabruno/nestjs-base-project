import Image from "next/image";
import Link from "next/link";
import { LinkPending } from "@/components/link-pending";
import { RoleIcon } from "@/components/role-icon";
import type { HeroLane, HeroRole, HeroRoles, Position } from "@/lib/api";
import { filterHref, type Filters } from "@/lib/filters";
import {
  bracketLabel,
  heroIcon,
  heroImage,
  integer,
  percent,
  scoreLabel,
} from "@/lib/format";

export const ROLE_NAMES = [
  "Carry",
  "Mid",
  "Offlane",
  "Support",
  "Hard Support",
];

// the mid lanes alone: its card lists the opponents it beats, not partners
const SOLO_LANE: Position = 2;

/** A percentage with its bar, filled up to it */
function Bar({
  value,
  className,
  title,
}: {
  value: number | null;
  className: string;
  title: string;
}) {
  return (
    <div className={`role-panel-bar ${className}`} title={title}>
      <span className="role-panel-bar-value">{percent(value)}</span>
      <span className="role-panel-bar-track" aria-hidden="true">
        <span style={{ width: `${Math.round((value ?? 0) * 100)}%` }} />
      </span>
    </div>
  );
}

/** A flag: a lane won (or lost) by far */
function Flag() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path d="M3 15V2h9l-2 3.5L12 9H4.5" />
    </svg>
  );
}

const LANE_RESULTS: {
  key: keyof Pick<HeroLane, "stompWin" | "win" | "draw" | "loss" | "stompLoss">;
  title: string;
  mark: React.ReactNode;
  className: string;
}[] = [
  { key: "stompWin", title: "Vitória larga", mark: <Flag />, className: "good" },
  { key: "win", title: "Vitória", mark: "V", className: "good" },
  { key: "draw", title: "Empate", mark: "E", className: "even" },
  { key: "loss", title: "Derrota", mark: "D", className: "bad" },
  { key: "stompLoss", title: "Derrota larga", mark: <Flag />, className: "bad" },
];

/** How the lanes ended, and the heroes of the lane */
function Lane({ lane, position }: { lane: HeroLane; position: Position }) {
  const solo = position === SOLO_LANE;
  const heroes = solo ? lane.strongAgainst : lane.partners;
  return (
    <>
      <div
        className="role-panel-lane"
        title={`Fase de rotas em ${integer(lane.matches)} rotas (STRATZ, última semana)`}
      >
        {LANE_RESULTS.map((result) => (
          <div key={result.key} title={result.title}>
            <span className={`role-panel-mark ${result.className}`}>
              {result.mark}
            </span>
            <span>{percent(lane[result.key], 0)}</span>
          </div>
        ))}
      </div>
      {heroes.length > 0 && (
        <div className="role-panel-heroes">
          <span>{solo ? "Mais forte contra" : "Parceiros sugeridos"}</span>
          <div>
            {heroes.map((hero) => (
              <Image
                unoptimized
                key={hero.id}
                src={heroIcon(hero.name)}
                alt={hero.localizedName}
                title={hero.localizedName}
                width={24}
                height={24}
              />
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/** A role of the hero, in the style of the Dota 2 client */
function RolePanel({
  role,
  popular,
  current,
  href,
}: {
  role: HeroRole;
  popular: boolean;
  current: boolean;
  href: string;
}) {
  return (
    <Link
      href={href}
      scroll={false}
      className={`role-panel role-card-${role.position}${current ? " role-selected" : ""}`}
      aria-current={current ? "page" : undefined}
      title={`${integer(role.matches)} partidas nesta função`}
    >
      <LinkPending />
      <div className="role-panel-head">
        <RoleIcon position={role.position} className="role-panel-icon" />
        <div className="role-panel-title">
          <span className="role-panel-name">
            {ROLE_NAMES[role.position - 1]}
          </span>
          {popular && <span className="role-panel-badge">Mais jogada</span>}
        </div>
        {role.score !== null && (
          <span className={`hero-score tier-${role.tier} role-panel-tag`}>
            {role.tier}
            <strong>{scoreLabel(role.score)}</strong>
          </span>
        )}
      </div>
      <Bar
        value={role.share}
        className="share"
        title="Parcela das partidas do herói nesta função"
      />
      <Bar
        value={role.winRate}
        className={
          role.winRate !== null && role.winRate >= 0.5 ? "good" : "bad"
        }
        title="Win rate nesta função"
      />
      {role.lane ? (
        <Lane lane={role.lane} position={role.position} />
      ) : (
        <p className="role-panel-empty">Sem dados da fase de rotas</p>
      )}
    </Link>
  );
}

/**
 * Header of the hero page: the hero in every role, in the style of the Dota 2
 * client (STRATZ data, ranked Immortal matches). Each role is a link that
 * shows the page for that role; the most played one is the default.
 */
export function RolesBar({
  name,
  localizedName,
  roles,
  path,
  filters,
  selected,
}: {
  name: string;
  localizedName: string;
  roles: HeroRoles;
  path: string;
  filters: Filters;
  /** the role shown (empty: all roles) */
  selected: Position | undefined;
}) {
  // all roles go in the URL, as the default of the page is a role
  const href = (role: Position | undefined) =>
    filterHref(path, filters, { role, allRoles: !role || undefined });
  return (
    <div className="roles-bar">
      <div className="roles-bar-hero">
        <Image
          unoptimized
          src={heroImage(name)}
          alt=""
          width={128}
          height={72}
          priority
        />
        <div>
          <h1>{localizedName}</h1>
          <p className="muted">
            Últimas 24 h · {bracketLabel(filters.bracket)}
          </p>
        </div>
        <Link
          href={href(undefined)}
          scroll={false}
          className={`roles-bar-all${selected === undefined ? " role-selected" : ""}`}
          aria-current={selected === undefined ? "page" : undefined}
        >
          <LinkPending />
          <span>Todas as funções</span>
          <span className="roles-bar-all-numbers">
            <span
              className={
                roles.all.winRate !== null && roles.all.winRate >= 0.5
                  ? "good"
                  : "bad"
              }
            >
              {percent(roles.all.winRate)}
            </span>
            <span className="muted">{integer(roles.all.matches)} partidas</span>
          </span>
        </Link>
      </div>
      <nav className="role-panels" aria-label="Função">
        {roles.positions.map((role) => (
          <RolePanel
            key={role.position}
            role={role}
            popular={role.position === roles.mostPlayed}
            current={role.position === selected}
            href={href(role.position)}
          />
        ))}
      </nav>
    </div>
  );
}
