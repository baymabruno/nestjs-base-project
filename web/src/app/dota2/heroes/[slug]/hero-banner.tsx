import Image from "next/image";
import Link from "next/link";
import { Hourglass, Route } from "lucide-react";
import { LinkPending } from "@/components/link-pending";
import { RoleIcon } from "@/games/dota2/components/role-icon";
import type {
  DurationStats,
  HeroLane,
  HeroRole,
  MetaHero,
  Position,
} from "@/games/dota2/api";
import { heroRender, scoreLabel } from "@/games/dota2/format";
import { integer, percent } from "@/lib/format";
import { HeroPanel } from "./hero-panel";
import { LANE_RESULTS, LaneHeroes, ROLE_NAMES } from "./roles";

// the duration bars reach the edge at 15 points from 50%
const DURATION_SPAN = 0.15;

/** The win rate of the role in a small ring: the arc fills up to it */
function MiniGauge({ winRate }: { winRate: number | null }) {
  const radius = 42;
  const length = 2 * Math.PI * radius;
  const good = winRate !== null && winRate >= 0.5;
  return (
    <svg className="mini-gauge" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r={radius} className="gauge-track" />
      <circle
        cx="50"
        cy="50"
        r={radius}
        className={`gauge-value ${good ? "good" : "bad"}`}
        strokeDasharray={`${(winRate ?? 0) * length} ${length}`}
        transform="rotate(-90 50 50)"
      />
    </svg>
  );
}

/**
 * Win rate by the duration of the match, in every role: bars from the 50%
 * line, to the right above it and to the left below it, with the value
 * written
 */
function DurationPanel({ durations }: { durations: MetaHero["durations"] }) {
  const rows: [string, DurationStats][] = [
    ["Até 35 min", durations.short],
    ["35–50 min", durations.medium],
    ["50 min +", durations.long],
  ];
  return (
    <HeroPanel
      title="WR por duração"
      icon={<Hourglass className="title-icon" aria-hidden="true" />}
      source={{
        label: "24h · todas",
        detail:
          "Todas as funções: partidas públicas Immortal das últimas 24 horas (OpenDota)",
      }}
    >
      <div className="duration-rows">
        {rows.map(([label, stats]) => {
          const rate = stats.winRate;
          const offset =
            rate === null
              ? 0
              : Math.max(-1, Math.min(1, (rate - 0.5) / DURATION_SPAN));
          return (
            <div
              key={label}
              className="duration-row"
              title={`${label}: ${percent(rate)} em ${integer(stats.matches)} partidas`}
            >
              <span className="duration-label">{label}</span>
              <span className="duration-track">
                <span
                  className={offset >= 0 ? "good" : "bad"}
                  style={
                    offset >= 0
                      ? { left: "50%", width: `${offset * 50}%` }
                      : { right: "50%", width: `${-offset * 50}%` }
                  }
                />
              </span>
              <span className="duration-value">{percent(rate)}</span>
            </div>
          );
        })}
      </div>
    </HeroPanel>
  );
}

/**
 * The lane phase of the role: a bar split in wins, draws and losses (the
 * large wins and losses count as wins and losses), each result below it, and
 * the heroes of the lane. Without STRATZ data (e.g. the first days of a
 * patch), the panel stays, with a note
 */
function LanePanel({
  lane,
  position,
}: {
  lane: HeroLane | null;
  position: Position;
}) {
  if (!lane) {
    return (
      <HeroPanel
        title="Fase de rotas"
        icon={<Route className="title-icon" aria-hidden="true" />}
        source={{
          label: "7d · função",
          detail: `Rotas de ${ROLE_NAMES[position - 1]} em partidas ranqueadas da última semana (STRATZ)`,
        }}
      >
        <p className="muted combat-empty">
          Sem dados de rota desta função no STRATZ no momento.
        </p>
      </HeroPanel>
    );
  }
  const total = LANE_RESULTS.reduce(
    (sum, result) => sum + result.value(lane),
    0,
  );
  const results = LANE_RESULTS.map((result) => ({
    ...result,
    share: total > 0 ? result.value(lane) / total : 0,
  }));
  return (
    <HeroPanel
      title="Fase de rotas"
      icon={<Route className="title-icon" aria-hidden="true" />}
      source={{
        label: "7d · função",
        detail: `${integer(lane.matches)} rotas de ${ROLE_NAMES[position - 1]} em partidas ranqueadas da última semana (STRATZ; Divine e Immortal juntos: o STRATZ não separa os dois nesses dados)`,
      }}
    >
      <div className="lane-bar" aria-hidden="true">
        {results.map((result) =>
          result.share > 0 ? (
            <span
              key={result.mark}
              className={result.className}
              style={{ width: `${result.share * 100}%` }}
            />
          ) : null,
        )}
      </div>
      <div className="lane-legend">
        {results.map((result) => (
          <div key={result.mark} title={result.title}>
            <span className={`lane-mark ${result.className}`}>
              {result.mark}
            </span>
            <span>{percent(result.share, 0)}</span>
          </div>
        ))}
      </div>
      <LaneHeroes lane={lane} position={position} />
    </HeroPanel>
  );
}

/** A role of the hero, as a button of the head */
export interface BannerRole {
  role: HeroRole;
  href: string;
  current: boolean;
}

/**
 * Head of the hero page, in 3 strips: who the hero is (the render, the name
 * with the score of the role selected and a button for each role), the role
 * selected in numbers, and the analysis (durations, lane phase and
 * matchups) in panels side by side
 */
export function HeroBanner({
  name,
  localizedName,
  subtitle,
  roles,
  role,
  durations,
  combats,
  period,
  periodDetail,
}: {
  name: string;
  localizedName: string;
  /** attribute and roles of the hero */
  subtitle: string | null;
  /** the roles shown, in buttons */
  roles: BannerRole[];
  /** the role selected */
  role: HeroRole | undefined;
  /** win rate by duration, in every role */
  durations: MetaHero["durations"] | null;
  /** the matchups of the hero, the last panel */
  combats?: React.ReactNode;
  /** the period and the rank of the data */
  period: string;
  /** a note on the period, in the tooltip */
  periodDetail?: string;
}) {
  const roleName = role ? ROLE_NAMES[role.position - 1] : "";
  return (
    <section className="hero-banner" id="visao-geral">
      <div className="hero-banner-render">
        {/* the full render, resized by Next.js (1.5 MB at the CDN) */}
        <Image
          src={heroRender(name)}
          alt=""
          width={300}
          height={300}
          sizes="300px"
          priority
        />
      </div>

      <div className="hero-banner-info">
        <div className="hero-banner-title">
          <h1>{localizedName}</h1>
          {role && role.score !== null && (
            <span
              className={`hero-score tier-${role.tier} hero-banner-score`}
              title={`Nota como ${roleName}`}
            >
              {role.tier}
              <strong>{scoreLabel(role.score)}</strong>
            </span>
          )}
        </div>
        <p className="hero-banner-subtitle">
          {subtitle && <span>{subtitle}</span>}
          <span className="muted" title={periodDetail}>
            {period}
          </span>
        </p>
      </div>

      {roles.length > 0 && (
        <nav className="hero-banner-roles" aria-label="Função">
          {roles.map(({ role: option, href, current }) => (
            <Link
              key={option.position}
              href={href}
              scroll={false}
              className={`hero-role-button role-card-${option.position}`}
              aria-current={current ? "page" : undefined}
              title={`${integer(option.matches)} partidas nesta função`}
            >
              <RoleIcon position={option.position} className="hero-role-icon" />
              {ROLE_NAMES[option.position - 1]}
              <LinkPending />
            </Link>
          ))}
        </nav>
      )}

      {role && (
        <dl className="hero-kpis">
          <div
            className="hero-kpi hero-kpi-main"
            title={`Win rate na função: ${percent(role.winRate)}`}
          >
            <MiniGauge winRate={role.winRate} />
            <div>
              <dt>Win rate</dt>
              <dd
                className={
                  role.winRate !== null && role.winRate >= 0.5 ? "good" : "bad"
                }
              >
                {percent(role.winRate)}
              </dd>
            </div>
          </div>
          <div className="hero-kpi">
            <dt>Partidas</dt>
            <dd>{integer(role.matches)}</dd>
          </div>
          <div className="hero-kpi">
            <dt title="A win rate mínima que a amostra garante (intervalo de Wilson)">
              WR mínima
            </dt>
            <dd>{percent(role.winRateLow)}</dd>
          </div>
          <div className="hero-kpi">
            <dt>Pick rate</dt>
            <dd>{percent(role.pickRate)}</dd>
          </div>
          <div className="hero-kpi">
            <dt title="A parcela das partidas do herói jogadas nesta função">
              % das partidas
            </dt>
            <dd>{percent(role.share)}</dd>
          </div>
          <div className="hero-kpi">
            <dt>Posição</dt>
            <dd>{role.rank ? `${role.rank}º de ${role.rankedHeroes}` : "–"}</dd>
          </div>
        </dl>
      )}

      <div className="hero-panels">
        {durations && <DurationPanel durations={durations} />}
        {role && <LanePanel lane={role.lane} position={role.position} />}
        {combats}
      </div>
    </section>
  );
}
