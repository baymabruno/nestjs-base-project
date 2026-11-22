"use client";

import Image from "next/image";
import Link from "next/link";
import { LinkPending } from "@/components/link-pending";
import { useMemo, useState } from "react";
import type { DurationStats } from "@/games/dota2/api";
import { filterHref, type Filters } from "@/games/dota2/filters";
import type { Tier } from "@/lib/api";
import { heroImage, heroSlug, scoreLabel } from "@/games/dota2/format";
import { integer, percent } from "@/lib/format";
import { sortRows, toggleSort, type SortRule } from "@/lib/sorting";
import { matchesName, pageButtons } from "@/lib/table-view";

/** A hero of the table: all roles (OpenDota) or a role (STRATZ) */
export interface HeroRow {
  id: number;
  name: string;
  localizedName: string;
  /** null: too few matches in the role to rank (100 or fewer) */
  score: number | null;
  tier: Tier | null;
  matches: number;
  winRate: number;
  pickRate: number;
  /** picked or banned: the draft priority */
  contestRate: number;
  /** null: the hero has no matches with the duration in the filters */
  durations: {
    short: DurationStats;
    medium: DurationStats;
    long: DurationStats;
  } | null;
}

type SortKey =
  | "hero"
  | "matches"
  | "winRate"
  | "pickRate"
  | "contestRate"
  | "short"
  | "medium"
  | "long";

// heroes per page
const PAGE_SIZE = 15;

const COLUMNS: { key: SortKey; label: string; title: string }[] = [
  {
    key: "hero",
    label: "Herói",
    title: "Nota (0 a 99) e tier, a foto e o nome do herói",
  },
  { key: "matches", label: "Partidas", title: "Partidas com o herói" },
  { key: "winRate", label: "Win rate", title: "Vitórias / partidas" },
  {
    key: "pickRate",
    label: "Pick rate",
    title: "Partidas com o herói / total de partidas",
  },
  {
    key: "contestRate",
    label: "Contestação",
    title:
      "Escolhido ou banido: a prioridade no draft (pick rate + taxa de banimento)",
  },
  {
    key: "short",
    label: "< 35 min",
    title: "Win rate em partidas de até 35 minutos",
  },
  {
    key: "medium",
    label: "35–50 min",
    title: "Win rate em partidas de 35 a 50 minutos",
  },
  {
    key: "long",
    label: "50+ min",
    title: "Win rate em partidas de 50 minutos ou mais",
  },
];

const valueOf = (hero: HeroRow, key: SortKey): number | string | null => {
  switch (key) {
    case "hero":
      return hero.localizedName;
    case "short":
    case "medium":
    case "long":
      return hero.durations?.[key].winRate ?? null;
    default:
      return hero[key];
  }
};

// win rate colored from 47% (red) to 53% (green)
const rateClass = (rate: number | null) =>
  rate === null ? "muted" : rate >= 0.53 ? "good" : rate <= 0.47 ? "bad" : "";

function DurationCell({ stats }: { stats: DurationStats | undefined }) {
  if (!stats) return <td className="muted">–</td>;
  return (
    <td
      className={rateClass(stats.winRate)}
      title={`${integer(stats.matches)} partidas`}
    >
      {percent(stats.winRate)}
    </td>
  );
}

/**
 * Heroes of the meta page, with multi-column sorting: the same columns for
 * all roles and for a role
 */
export function HeroTable({
  heroes,
  filters,
}: {
  heroes: HeroRow[];
  /** the filters of the page (role, period), kept in the links to the heroes */
  filters: Filters;
}) {
  // empty: the order of the API (score, highest first)
  const [rules, setRules] = useState<SortRule<SortKey>[]>([]);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");

  const sorted = useMemo(
    () => sortRows(heroes, rules, valueOf),
    [heroes, rules],
  );
  // the place in the ranking: kept while searching
  const placeOf = useMemo(
    () => new Map(sorted.map((hero, index) => [hero.id, index + 1])),
    [sorted],
  );
  const found = useMemo(
    () => sorted.filter((hero) => matchesName(hero.localizedName, search)),
    [sorted, search],
  );
  const pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  // a page beyond the end (fewer heroes than before) shows the last one
  const current = Math.min(page, pages - 1);
  const first = current * PAGE_SIZE;
  const visible = found.slice(first, first + PAGE_SIZE);

  return (
    <>
      <div className="table-toolbar">
        <input
          className="table-search"
          type="search"
          placeholder="Buscar herói"
          aria-label="Buscar herói pelo nome"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(0);
          }}
        />
      </div>
      <div className="table-wrap">
        <table className="hero-table">
          {/* fixed widths: sorting or paging never resizes the columns */}
          <colgroup>
            <col className="col-rank" />
            {COLUMNS.map((column) => (
              <col
                key={column.key}
                className={column.key === "hero" ? "col-hero" : "col-number"}
              />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th className="rank">#</th>
              {COLUMNS.map((column) => {
                const position = rules.findIndex(
                  (rule) => rule.key === column.key,
                );
                const rule = rules[position];
                return (
                  <th
                    key={column.key}
                    title={column.title}
                    className={column.key === "hero" ? "text-left" : undefined}
                    aria-sort={
                      // only the column that decides the order
                      position === 0
                        ? rule.desc
                          ? "descending"
                          : "ascending"
                        : undefined
                    }
                  >
                    <button
                      type="button"
                      // a new order starts again at the first page
                      onClick={() => {
                        setRules((rules) => toggleSort(rules, column.key));
                        setPage(0);
                      }}
                    >
                      {column.label}
                      {rule && (
                        <span className="sort-indicator">
                          {rule.desc ? " ↓" : " ↑"}
                          {rules.length > 1 && <sup>{position + 1}</sup>}
                        </span>
                      )}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visible.map((hero) => (
              <tr key={hero.id}>
                <td className="rank">{placeOf.get(hero.id)}</td>
                <td className="text-left">
                  <Link
                    href={filterHref(`/dota2/heroes/${heroSlug(hero.name)}`, filters, {})}
                    className="hero-cell"
                    title={hero.localizedName}
                  >
                    {/* the score is joined to the left of the portrait */}
                    <span className="hero-portrait">
                      {hero.score === null || hero.tier === null ? (
                        <span
                          className="hero-score hero-score-none"
                          title="Sem nota: 100 partidas ou menos na função"
                        >
                          <strong>–</strong>
                        </span>
                      ) : (
                        <span
                          className={`hero-score tier-${hero.tier}`}
                          title={`Nota ${scoreLabel(hero.score)} (tier ${hero.tier})`}
                        >
                          {hero.tier}
                          <strong>{scoreLabel(hero.score)}</strong>
                        </span>
                      )}
                      <Image
                        unoptimized
                        src={heroImage(hero.name)}
                        alt=""
                        width={48}
                        height={27}
                      />
                    </span>
                    {/* hidden on a phone (only the image), still read aloud */}
                    <span className="hero-name">{hero.localizedName}</span>
                    <LinkPending />
                  </Link>
                </td>
                <td>{integer(hero.matches)}</td>
                <td className={rateClass(hero.winRate)}>
                  {percent(hero.winRate)}
                </td>
                <td>{percent(hero.pickRate)}</td>
                <td>{percent(hero.contestRate)}</td>
                <DurationCell stats={hero.durations?.short} />
                <DurationCell stats={hero.durations?.medium} />
                <DurationCell stats={hero.durations?.long} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {found.length === 0 && (
        <p className="notice">Nenhum herói com &quot;{search}&quot; no nome.</p>
      )}
      {pages > 1 && (
        <nav className="pagination" aria-label="Páginas da tabela">
          <button
            type="button"
            disabled={current === 0}
            onClick={() => setPage(current - 1)}
            aria-label="Página anterior"
          >
            ‹<span className="pagination-text"> Anterior</span>
          </button>
          {pageButtons(current, pages).map((number, index) =>
            number === "gap" ? (
              <span key={`gap-${index}`} className="pagination-gap">
                …
              </span>
            ) : (
              <button
                key={number}
                type="button"
                aria-current={number === current ? "page" : undefined}
                onClick={() => setPage(number)}
              >
                {number + 1}
              </button>
            ),
          )}
          <button
            type="button"
            disabled={current === pages - 1}
            onClick={() => setPage(current + 1)}
            aria-label="Próxima página"
          >
            <span className="pagination-text">Próxima </span>›
          </button>
          <span className="pagination-count">
            {first + 1}–{first + visible.length} de {found.length} heróis
          </span>
        </nav>
      )}
    </>
  );
}
