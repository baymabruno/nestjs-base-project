import Image from "next/image";
import Link from "next/link";
import { Trophy } from "lucide-react";
import { LinkPending } from "@/components/link-pending";
import { RoleIcon } from "@/games/dota2/components/role-icon";
import type { Position, RoleHero, Roles } from "@/games/dota2/api";
import { filterHref, type Filters } from "@/games/dota2/filters";
import { heroRender, heroSlug, scoreLabel } from "@/games/dota2/format";
import { integer, percent } from "@/lib/format";

const ROLES: { value: Position; label: string }[] = [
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
      href={`/dota2/heroes/${heroSlug(hero.name)}?role=${position}`}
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
 * heroes by the score of the role (STRATZ data of the last 24 hours)
 */
export function TopRoles({
  filters,
  roles,
}: {
  /** with the role chosen (Carry when none) */
  filters: Filters & { role: Position };
  /** the role chosen (STRATZ) */
  roles: Roles | null;
}) {
  const role = filters.role;
  const cards = (roles?.heroes ?? [])
    .slice(0, CARDS)
    .map((hero) => ({ position: role, hero }));

  return (
    <section className="top-roles">
      <div className="role-tabs" role="tablist" aria-label="Função">
        {ROLES.map((tab) => (
          <Link
            key={tab.label}
            href={filterHref("/dota2/meta", filters, { role: tab.value })}
            role="tab"
            aria-selected={tab.value === role}
            scroll={false}
          >
            {tab.label}
            <LinkPending />
          </Link>
        ))}
      </div>
      <h2 className="section-title">
        <Trophy className="title-icon" aria-hidden="true" />
        Top heróis
      </h2>
      {!roles?.available ? (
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
          <p className="hint">
            Os heróis de maior nota da função, em partidas ranqueadas Immortal
            (All Pick) das últimas 24 horas, com dados do{" "}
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
