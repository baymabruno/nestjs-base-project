import Image from "next/image";
import Link from "next/link";
import { Trophy } from "lucide-react";
import { LinkPending } from "@/components/link-pending";
import { RoleIcon } from "@/games/dota2/components/role-icon";
import type { Position, RoleHero, Roles } from "@/games/dota2/api";
import { PeriodTabs } from "@/games/dota2/components/period-tabs";
import { filterHref, type Filters } from "@/games/dota2/filters";
import {
  heroRender,
  heroSlug,
  rolePeriodLabel,
  ROLE_NAMES,
  roleName,
  scoreLabel,
} from "@/games/dota2/format";
import type { Tier } from "@/lib/api";
import { integer, percent } from "@/lib/format";

// cards: 3 columns and 2 rows; on a phone, 2 columns and 3 rows
const CARDS = 6;

/** A hero of the ranking of the role: with a score and a tier */
type RankedHero = RoleHero & { score: number; tier: Tier };

function Card({
  position,
  hero,
  href,
}: {
  position: Position;
  hero: RankedHero;
  href: string;
}) {
  return (
    <Link
      href={href}
      className={`role-card role-card-${position}`}
      title={`${hero.localizedName}: ${integer(hero.matches)} partidas`}
    >
      <LinkPending />
      <div className="role-card-text">
        <span className="role-card-role">{roleName(position)}</span>
        <span className="role-card-name">{hero.localizedName}</span>
        {/* the win rate and the score, side by side */}
        <div className="role-card-stats">
          <div className="role-card-stat">
            <strong
              className={`role-card-rate ${hero.winRate >= 0.5 ? "good" : "bad"}`}
            >
              {percent(hero.winRate)}
            </strong>
            <span className="role-card-label">Win rate</span>
          </div>
          {/* hidden on a phone: the win rate alone */}
          <div className="role-card-stat role-card-score">
            {/* the tier and the score in one tag, as in the hero table */}
            <span className={`hero-score tier-${hero.tier} role-card-tag`}>
              {hero.tier}
              <strong>{scoreLabel(hero.score)}</strong>
            </span>
            <span className="role-card-label">Nota</span>
          </div>
        </div>
      </div>
      <RoleIcon position={position} />
      {/* the full render, resized by Next.js (1.5 MB at the CDN) */}
      <Image
        className="role-card-hero"
        src={heroRender(hero.name)}
        alt=""
        width={180}
        height={180}
        sizes="180px"
      />
    </Link>
  );
}

/**
 * Top heroes of the role chosen, in the style of the Dota 2 client: its best
 * heroes by the score of the role (STRATZ data of the period of the page)
 */
export function TopRoles({
  filters,
  roles,
}: {
  /** with the role chosen (Carry when none) */
  filters: Filters & { role: Position };
  /** the role chosen (STRATZ) */
  roles: Roles;
}) {
  const role = filters.role;
  // the ranked heroes only: those with a score (more than 100 matches)
  const cards = roles.heroes
    .filter(
      (hero): hero is RankedHero =>
        hero.score !== null && hero.tier !== null,
    )
    .slice(0, CARDS)
    .map((hero) => ({
      position: role,
      hero,
      // the role and the period of the page go with the hero
      href: filterHref(`/dota2/heroes/${heroSlug(hero.name)}`, filters, {}),
    }));

  return (
    <section className="top-roles">
      <div className="role-tabs" role="tablist" aria-label="Função">
        {ROLE_NAMES.map((name, index) => {
          const position = (index + 1) as Position;
          return (
            <Link
              key={name}
              href={filterHref("/dota2/meta", filters, { role: position })}
              role="tab"
              aria-selected={position === role}
              scroll={false}
            >
              {name}
              <LinkPending />
            </Link>
          );
        })}
      </div>
      <PeriodTabs path="/dota2/meta" filters={filters} />
      <h2 className="section-title">
        <Trophy className="title-icon" aria-hidden="true" />
        Top heróis
      </h2>
      {!roles.available ? (
        <p className="notice">
          Os dados por função ainda não estão disponíveis.
        </p>
      ) : cards.length === 0 ? (
        <p className="notice">
          {roles.heroes.length === 0
            ? "Ainda não há partidas para esta função."
            : "Nenhum herói com mais de 100 partidas nesta função no período."}
        </p>
      ) : (
        <>
          <div className="role-cards">
            {cards.map((card) => (
              <Card key={`${card.position}-${card.hero.id}`} {...card} />
            ))}
          </div>
          <p className="hint">
            Os heróis de maior nota da função, em partidas ranqueadas Immortal
            (All Pick), período: {rolePeriodLabel(filters.period).toLowerCase()},
            com dados do{" "}
            <a href="https://stratz.com" target="_blank" rel="noreferrer">
              STRATZ
            </a>
            . A nota (0 a 99) combina a win rate e a contestação na função (a
            pick rate mais os banimentos do herói, na parcela das escolhas dele
            nessa função), como no Dota2ProTracker, e é esticada entre os heróis
            da função: o melhor fica com 99. Passe o mouse num cartão para ver as
            partidas.
          </p>
        </>
      )}
    </section>
  );
}
