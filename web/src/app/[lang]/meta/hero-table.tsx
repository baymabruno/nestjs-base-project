"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import type { DurationStats, Tier } from "@/lib/api";
import {
  getFormat,
  heroImage,
  heroSlug,
  scoreLabel,
  type Format,
} from "@/lib/format";
import { sortRows, toggleSort, type SortRule } from "./sorting";
import { matchesName, pageButtons } from "./table-view";

/** A hero of the table: all roles (OpenDota) or a role (STRATZ) */
export interface HeroRow {
  id: number;
  name: string;
  localizedName: string;
  score: number;
  tier: Tier;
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

type Texts = Dictionary["table"];

const columns = (
  t: Texts,
): { key: SortKey; label: string; title: string }[] => [
  { key: "hero", label: t.hero, title: t.heroTitle },
  { key: "matches", label: t.matches, title: t.matchesTitle },
  { key: "winRate", label: "Win rate", title: t.winRateTitle },
  { key: "pickRate", label: "Pick rate", title: t.pickRateTitle },
  { key: "contestRate", label: t.contest, title: t.contestTitle },
  { key: "short", label: "< 35 min", title: t.shortTitle },
  { key: "medium", label: "35–50 min", title: t.mediumTitle },
  { key: "long", label: "50+ min", title: t.longTitle },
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

function DurationCell({
  stats,
  format,
  matchesLabel,
}: {
  stats: DurationStats | undefined;
  format: Format;
  /** "{count} partidas" */
  matchesLabel: string;
}) {
  if (!stats) return <td className="muted">–</td>;
  return (
    <td
      className={rateClass(stats.winRate)}
      title={fill(matchesLabel, { count: format.integer(stats.matches) })}
    >
      {format.percent(stats.winRate)}
    </td>
  );
}

/**
 * Heroes of the meta page, with multi-column sorting: the same columns for
 * all roles and for a role
 */
export function HeroTable({
  lang,
  t,
  matchesLabel,
  heroes,
  filters,
}: {
  lang: Locale;
  /** the texts of the table, in the language of the page */
  t: Texts;
  /** "{count} partidas", in the language of the page */
  matchesLabel: string;
  heroes: HeroRow[];
  /** shown next to the name search (e.g. the rank filter) */
  filters?: ReactNode;
}) {
  const format = getFormat(lang);
  const { integer, percent } = format;
  const COLUMNS = columns(t);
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
          placeholder={t.search}
          aria-label={t.searchLabel}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(0);
          }}
        />
        {filters}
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
                    href={`/${lang}/heroes/${heroSlug(hero.name)}`}
                    className="hero-cell"
                    title={hero.localizedName}
                  >
                    {/* the score is joined to the left of the portrait */}
                    <span className="hero-portrait">
                      <span
                        className={`hero-score tier-${hero.tier}`}
                        title={fill(t.scoreTitle, {
                          score: scoreLabel(hero.score),
                          tier: hero.tier,
                        })}
                      >
                        {hero.tier}
                        <strong>{scoreLabel(hero.score)}</strong>
                      </span>
                      <Image
                        src={heroImage(hero.name)}
                        alt=""
                        width={48}
                        height={27}
                      />
                    </span>
                    {/* hidden on a phone (only the image), still read aloud */}
                    <span className="hero-name">{hero.localizedName}</span>
                  </Link>
                </td>
                <td>{integer(hero.matches)}</td>
                <td className={rateClass(hero.winRate)}>
                  {percent(hero.winRate)}
                </td>
                <td>{percent(hero.pickRate)}</td>
                <td>{percent(hero.contestRate)}</td>
                {(["short", "medium", "long"] as const).map((duration) => (
                  <DurationCell
                    key={duration}
                    stats={hero.durations?.[duration]}
                    format={format}
                    matchesLabel={matchesLabel}
                  />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {found.length === 0 && (
        <p className="notice">{fill(t.notFound, { search })}</p>
      )}
      {pages > 1 && (
        <nav className="pagination" aria-label={t.pages}>
          <button
            type="button"
            disabled={current === 0}
            onClick={() => setPage(current - 1)}
            aria-label={t.previousPage}
          >
            ‹<span className="pagination-text"> {t.previous}</span>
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
            aria-label={t.nextPage}
          >
            <span className="pagination-text">{t.next} </span>›
          </button>
          <span className="pagination-count">
            {fill(t.count, {
              from: first + 1,
              to: first + visible.length,
              total: found.length,
            })}
          </span>
        </nav>
      )}
    </>
  );
}
