import Image from "next/image";
import Link from "next/link";
import { LinkPending } from "@/components/link-pending";
import type { MetaHeroes, Position, RoleHero, Roles } from "@/lib/api";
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

/** Icon of each role, drawn in the color of its card (globals.css) */
function RoleIcon({ position }: { position: Position }) {
  const paths: Record<Position, string> = {
    // sword
    1: "M5 19 19 5M14 5h5v5M7 13l4 4M4 20l3-3",
    // bow and arrow
    2: "M6 4c8 2 12 6 14 14M6 4l14 14M4 20 15 9M15 9h-4M15 9v4",
    // shield with a bolt
    3: "M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6zM13 7l-3 6h4l-3 5",
    // hand with a flame
    4: "M5 20h10l4-4M12 10c0-3 3-4 3-7 2 2 3 4 3 6a3 3 0 0 1-6 1zM5 16h7",
    // hand with a leaf
    5: "M5 20h10l4-4M5 16h7M13 11c0-4 3-7 7-7 0 4-3 7-7 7zM13 11l4-4",
  };
  return (
    <svg
      className="role-card-icon"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      aria-hidden="true"
    >
      <path d={paths[position]} />
    </svg>
  );
}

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
 * score, without a hero already shown) to fill the 6 cards. Each card shows
 * the score of the hero in every role, the one of the table below: the score
 * of a role is stretched (the best of the role is 99), so the best of each
 * role would all be 99.
 */
function allRolesCards(byRole: Roles[], allHeroes: MetaHeroes) {
  const overall = new Map(
    allHeroes.heroes.map((hero) => [hero.id, { score: hero.score, tier: hero.tier }]),
  );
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
  return (next ? [...cards, next] : cards).map((card) => ({
    ...card,
    hero: { ...card.hero, ...overall.get(card.hero.id) },
  }));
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
  allHeroes,
}: {
  filters: Filters;
  /** the role chosen (STRATZ) */
  roles: Roles | null;
  /** "Todas": every role, from carry to hard support */
  byRole: Roles[] | null;
  /** every hero, in every role: the scores of the cards in "Todas" */
  allHeroes: MetaHeroes;
}) {
  const role = filters.role;
  const cards = role
    ? (roles?.heroes ?? [])
        .slice(0, CARDS)
        .map((hero) => ({ position: role, hero }))
    : allRolesCards(byRole ?? [], allHeroes);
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
              . A win rate é a da função; a nota é a do herói em todas as
              funções, a mesma da tabela abaixo. Passe o mouse num cartão para
              ver as partidas.
            </p>
          )}
        </>
      )}
    </section>
  );
}
