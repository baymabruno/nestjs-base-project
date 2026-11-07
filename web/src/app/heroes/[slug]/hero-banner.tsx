import Image from "next/image";
import { RoleIcon } from "@/components/role-icon";
import type { DurationStats, HeroRole } from "@/lib/api";
import { heroRender, integer, percent, scoreLabel } from "@/lib/format";

// the duration bars reach the edge at 15 points from 50%
const DURATION_SPAN = 0.15;

/** The win rate of the role in a ring: the arc fills up to it */
function WinRateGauge({ winRate }: { winRate: number | null }) {
  const radius = 44;
  const length = 2 * Math.PI * radius;
  const value = winRate ?? 0;
  const good = winRate !== null && winRate >= 0.5;
  return (
    <figure className="gauge" title={`Win rate na função: ${percent(winRate)}`}>
      <svg viewBox="0 0 100 100" width="132" height="132" aria-hidden="true">
        <circle cx="50" cy="50" r={radius} className="gauge-track" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          className={`gauge-value ${good ? "good" : "bad"}`}
          strokeDasharray={`${value * length} ${length}`}
          transform="rotate(-90 50 50)"
        />
        {/* 50%: the reference, at the bottom of the ring */}
        <line x1="50" y1="88" x2="50" y2="100" className="gauge-mark" />
      </svg>
      <figcaption>
        <strong>{percent(winRate)}</strong>
        <span>win rate</span>
      </figcaption>
    </figure>
  );
}

/**
 * Win rate by the duration of the match: bars from the 50% line, to the
 * right above it and to the left below it, with the value written
 */
function DurationChart({
  durations,
}: {
  durations: {
    short: DurationStats;
    medium: DurationStats;
    long: DurationStats;
  };
}) {
  const rows: [string, DurationStats][] = [
    ["Até 35 min", durations.short],
    ["35 a 50 min", durations.medium],
    ["50 min +", durations.long],
  ];
  return (
    <figure className="duration-chart">
      <figcaption>Win rate por duração (todas as funções)</figcaption>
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
    </figure>
  );
}

/**
 * Head of the hero page: the hero in full body, the role selected in numbers
 * and its win rate in charts
 */
export function HeroBanner({
  name,
  localizedName,
  subtitle,
  roleName,
  role,
  durations,
  period,
}: {
  name: string;
  localizedName: string;
  /** attribute and roles of the hero */
  subtitle: string | null;
  roleName: string;
  role: HeroRole | undefined;
  durations: {
    short: DurationStats;
    medium: DurationStats;
    long: DurationStats;
  } | null;
  /** the period and the rank of the data */
  period: string;
}) {
  return (
    <section className="hero-banner">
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
        <h1>{localizedName}</h1>
        {subtitle && <p className="hero-banner-subtitle">{subtitle}</p>}
        <p className="muted hero-banner-period">{period}</p>
        {role && (
          <div className={`hero-banner-role role-card-${role.position}`}>
            <RoleIcon position={role.position} className="hero-banner-icon" />
            <span>{roleName}</span>
            {role.score !== null && (
              <span className={`hero-score tier-${role.tier}`}>
                {role.tier}
                <strong>{scoreLabel(role.score)}</strong>
              </span>
            )}
          </div>
        )}
        {role && (
          <dl className="hero-banner-stats">
            <div>
              <dt>Partidas</dt>
              <dd>{integer(role.matches)}</dd>
            </div>
            <div>
              <dt title="O mínimo que a amostra garante (Wilson)">
                WR ajustada
              </dt>
              <dd>{percent(role.winRateLow)}</dd>
            </div>
            <div>
              <dt>Pick rate</dt>
              <dd>{percent(role.pickRate)}</dd>
            </div>
            <div>
              <dt>Na função</dt>
              <dd>{percent(role.share)}</dd>
            </div>
            <div>
              <dt>Posição</dt>
              <dd>
                {role.rank ? `${role.rank}º de ${role.rankedHeroes}` : "–"}
              </dd>
            </div>
          </dl>
        )}
      </div>
      <div className="hero-banner-charts">
        {role && <WinRateGauge winRate={role.winRate} />}
        {durations && <DurationChart durations={durations} />}
      </div>
    </section>
  );
}
