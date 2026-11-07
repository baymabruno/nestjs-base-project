import Image from "next/image";
import Link from "next/link";
import { LinkPending } from "@/components/link-pending";
import { RoleIcon } from "@/components/role-icon";
import type { Position, RoleHero, Roles } from "@/lib/api";
import { filterHref, type Filters } from "@/lib/filters";
import {
  heroRender,
  heroSlug,
  integer,
  percent,
  scoreLabel,
} from "@/lib/format";

const ROLES: { value?: Position; label: string }[] = [
  { label: "Todas" },
  { value: 1, label: "Carry" },
  { value: 2, label: "Mid" },
  { value: 3, label: "Offlane" },
  { value: 4, label: "Support" },
  { value: 5, label: "Hard Support" },
];
const ROLE_NAMES = ["Carry", "Mid", "Offlane", "Support", "Hard Support"];
// cards: 3 columns and 2 rows; on a phone, 2 columns and 3 rows
const CARDS = 6;

function Card({ position, hero }: { position: Position; hero: RoleHero }) {
  return (
    <Link
      href={`/heroes/${heroSlug(hero.name)}?role=${position}`}
      className={`role-card role-card-${position}`}
      title={`${hero.localizedName}: ${integer(hero.matches)} partidas`}
    >
      <LinkPending />
      <div className="role-card-text">
        <span className="role-card-role">{ROLE_NAMES[position - 1]}</span>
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
          <div className="role-card-stat">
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
 * "Todas": the best hero of each role, then the next best of any role (by
 * score, without a hero already shown) to fill the 6 cards; each card shows
 * the score of the hero in the role of the card
 */
function allRolesCards(byRole: Roles[]) {
  const cards = byRole.flatMap((ranking, index) =>
    ranking.heroes[0]
      ? [{ position: (index + 1) as Position, hero: ranking.heroes[0] }]
      : [],
  );
  const shown = new Set(cards.map((card) => card.hero.id));
  const next = byRole
    .flatMap((ranking, index) =>
      ranking.heroes.map((hero) => ({ position: (index + 1) as Position, hero })),
    )
    .filter((card) => !shown.has(card.hero.id))
    .sort((a, b) => b.hero.score - a.hero.score)[0];
  return next ? [...cards, next] : cards;
}

/**
 * Top heroes, in the style of the Dota 2 client: in "Todas", the best hero
 * of each role; in a role, its best heroes. By the score of the role (STRATZ
 * data of the last 24 hours).
 */
export function TopRoles({
  filters,
  roles,
  byRole,
}: {
  filters: Filters;
  /** the role chosen (STRATZ) */
  roles: Roles | null;
  /** "Todas": every role, from carry to hard support */
  byRole: Roles[] | null;
}) {
  const role = filters.role;
  const cards = role
    ? (roles?.heroes ?? [])
        .slice(0, CARDS)
        .map((hero) => ({ position: role, hero }))
    : allRolesCards(byRole ?? []);
  const available = role ? roles?.available : byRole?.some((r) => r.available);

  return (
    <section className="top-roles">
      <div className="role-tabs" role="tablist" aria-label="Função">
        {ROLES.map((tab) => (
          <Link
            key={tab.label}
            href={filterHref("/meta", filters, { role: tab.value })}
            role="tab"
            aria-selected={tab.value === filters.role}
            scroll={false}
          >
            {tab.label}
            <LinkPending />
          </Link>
        ))}
      </div>
      <h2 className="section-title">Top heróis</h2>
      {!available ? (
        <p className="notice">
          Os dados por função ainda não estão disponíveis.
        </p>
      ) : cards.length === 0 ? (
        <p className="notice">Ainda não há partidas para esta função.</p>
      ) : (
        <>
          <div className="role-cards">
            {cards.map((card) => (
              <Card key={`${card.position}-${card.hero.id}`} {...card} />
            ))}
          </div>
          {role ? (
            <p className="hint">
              Os heróis de maior nota da função, em partidas ranqueadas
              Immortal (All Pick) das últimas 24 horas, com dados do{" "}
              <a href="https://stratz.com" target="_blank" rel="noreferrer">
                STRATZ
              </a>
              . A nota (0 a 99) combina a win rate e a contestação na função (a
              pick rate mais os banimentos do herói, na parcela das escolhas
              dele nessa função), como no Dota2ProTracker, e é esticada entre os
              heróis da função: o melhor fica com 99. Passe o mouse num cartão
              para ver as partidas.
            </p>
          ) : (
            <p className="hint">
              O herói de maior nota de cada função, e o próximo de maior nota em
              qualquer função, em partidas ranqueadas Immortal (All Pick) das
              últimas 24 horas, com dados do{" "}
              <a href="https://stratz.com" target="_blank" rel="noreferrer">
                STRATZ
              </a>
              . A win rate e a nota são as do herói na função do cartão; a nota
              é esticada entre os heróis da função (o melhor fica com 99).
              Passe o mouse num cartão para ver as partidas.
            </p>
          )}
        </>
      )}
    </section>
  );
}
