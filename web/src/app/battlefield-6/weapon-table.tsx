"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { LinkPending } from "@/components/link-pending";
import {
  DEFAULT_WINDOW,
  RANGES,
  rangeLabel,
  typeLabel,
  type MetaWindow,
  type Range,
  type Weapon,
} from "@/games/battlefield6/api";
import { decimal, integer, percent } from "@/lib/format";
import { ttkLabel } from "@/games/battlefield6/format";
import { sortRows, toggleSort, type SortRule } from "@/lib/sorting";
import { matchesName, pageButtons } from "@/lib/table-view";

// weapons per page
const PAGE_SIZE = 15;

type SortKey =
  | "weapon"
  | "usageRate"
  | "pickRate"
  | "kpm"
  | "accuracy"
  | "headshotRate"
  | "kills"
  | "killsPerLife"
  | "control"
  | "ttk"
  | "minutes"
  | "hipfireRate"
  | "range";

/** The columns; in a range tab, the usage and the TTK are of that range */
const columnsOf = (
  range?: Range,
): { key: SortKey; label: string; title: string }[] => [
  {
    key: "weapon",
    label: "Arma",
    title: range
      ? `Nota no alcance ${rangeLabel(range).toLowerCase()} (0 a 99) e tier, a arma e o tipo`
      : "Nota (0 a 99) e tier, a arma e o tipo",
  },
  {
    key: "usageRate",
    label: "Uso",
    title: range
      ? "Parcela da arma no tempo de todas as armas neste alcance"
      : "Parcela do tempo equipado de todas as armas da amostra",
  },
  {
    key: "pickRate",
    label: "Pick rate",
    title:
      "Jogadores que usaram a arma por 3 minutos ou mais / jogadores ativos na janela",
  },
  { key: "kills", label: "Kills", title: "Kills com a arma, somando os jogadores" },
  { key: "kpm", label: "KPM", title: "Kills por minuto com a arma equipada" },
  {
    key: "killsPerLife",
    label: "Kills/vida",
    title: "Kills por vida (spawn) com a arma",
  },
  { key: "accuracy", label: "Precisão", title: "Tiros acertados / disparados" },
  {
    key: "headshotRate",
    label: "Headshot",
    title: "Kills com tiro na cabeça / kills",
  },
  {
    key: "hipfireRate",
    label: "Sem mirar",
    title: "Kills sem mirar / kills: quanto a arma é usada de perto",
  },
  {
    key: "range",
    label: "Alcance",
    title:
      "Alcance da arma mirando, pelo alcance efetivo (Sym.gg): curto até 15 m, médio de 15 a 50 m, longo a partir de 50 m",
  },
  {
    key: "control",
    label: "Controle",
    title:
      "Índice de recuo, 0 a 100 entre todas as armas (Sym.gg, sem acessórios): maior é mais fácil de controlar",
  },
  {
    key: "ttk",
    label: `TTK ${range ? RANGES.find((item) => item.value === range)!.meters : 10} m`,
    title:
      "Tempo para abater na distância, todos os tiros no corpo (Sym.gg); menor é melhor",
  },
  {
    key: "minutes",
    label: "Minutos",
    title: "Minutos com a arma equipada na janela, somando os jogadores",
  },
];

const RANGE_ORDER: Record<Range, number> = { short: 0, medium: 1, long: 2 };

const valueOf = (weapon: Weapon, key: SortKey): number | string | null =>
  key === "weapon"
    ? weapon.name
    : key === "range"
      ? weapon.rangeClass
        ? RANGE_ORDER[weapon.rangeClass]
        : null
      : key === "hipfireRate"
        ? (weapon.hipfireRate ?? null)
        : key === "killsPerLife"
          ? (weapon.killsPerLife ?? null)
          : key === "control"
            ? (weapon.indices?.control ?? null)
            : weapon[key];

/**
 * Weapons of the Battlefield 6 page, with multi-column sorting; the ones
 * without a score (small sample) come last in the default order
 */
export function WeaponTable({
  weapons,
  window,
  range,
}: {
  weapons: Weapon[];
  window: MetaWindow;
  /** a range tab: the score, the usage and the TTK of that range */
  range?: Range;
}) {
  const COLUMNS = columnsOf(range);
  const query = window === DEFAULT_WINDOW ? "" : `?window=${window}`;
  // empty: the order of the API (score, highest first)
  const [rules, setRules] = useState<SortRule<SortKey>[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);

  const sorted = useMemo(
    () => sortRows(weapons, rules, valueOf),
    [weapons, rules],
  );
  const placeOf = useMemo(
    () => new Map(sorted.map((weapon, index) => [weapon.id, index + 1])),
    [sorted],
  );
  const found = sorted.filter((weapon) => matchesName(weapon.name, search));
  const pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  // a page beyond the end (fewer weapons than before) shows the last one
  const current = Math.min(page, pages - 1);
  const first = current * PAGE_SIZE;
  const visible = found.slice(first, first + PAGE_SIZE);

  return (
    <>
      <div className="table-toolbar">
        <input
          className="table-search"
          type="search"
          placeholder="Buscar arma"
          aria-label="Buscar arma pelo nome"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(0);
          }}
        />
      </div>
      <div className="table-wrap">
        <table className="hero-table weapon-table">
          <colgroup>
            <col className="col-rank" />
            {COLUMNS.map((column) => (
              <col
                key={column.key}
                className={column.key === "weapon" ? "col-hero" : "col-number"}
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
                    className={column.key === "weapon" ? "text-left" : undefined}
                    aria-sort={
                      position === 0
                        ? rule.desc
                          ? "descending"
                          : "ascending"
                        : undefined
                    }
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setRules((rules) => toggleSort(rules, column.key));
                        // a new order starts again at the first page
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
            {visible.map((weapon) => (
              <tr
                key={weapon.id}
                className={weapon.score === null ? "unranked" : undefined}
                title={
                  weapon.score === null
                    ? "Amostra pequena na janela: sem nota"
                    : undefined
                }
              >
                <td className="rank">{placeOf.get(weapon.id)}</td>
                <td className="text-left">
                  <Link
                    href={`/battlefield-6/weapons/${weapon.slug}${query}`}
                    className="hero-cell weapon-cell"
                    title={weapon.name}
                  >
                    {weapon.tier && weapon.score !== null && (
                      <span
                        className={`hero-score tier-${weapon.tier}`}
                        title={`Nota ${weapon.score} (tier ${weapon.tier})`}
                      >
                        {weapon.tier}
                        <strong>{weapon.score}</strong>
                      </span>
                    )}
                    {/* without an image, the empty space keeps the name aligned */}
                    {weapon.image ? (
                      <Image
                        unoptimized
                        src={weapon.image}
                        alt=""
                        width={72}
                        height={36}
                        className="weapon-thumb"
                      />
                    ) : (
                      <span className="weapon-thumb" aria-hidden="true" />
                    )}
                    <span className="weapon-name">
                      {weapon.name}
                      <small>{typeLabel(weapon.type)}</small>
                    </span>
                    <LinkPending />
                  </Link>
                </td>
                <td>{percent(weapon.usageRate)}</td>
                <td title={`${integer(weapon.players)} jogadores`}>
                  {percent(weapon.pickRate, 0)}
                </td>
                <td>{integer(weapon.kills)}</td>
                <td>{decimal(weapon.kpm)}</td>
                <td>
                  {weapon.killsPerLife === null || weapon.killsPerLife === undefined
                    ? "–"
                    : decimal(weapon.killsPerLife)}
                </td>
                <td>{percent(weapon.accuracy)}</td>
                <td>{percent(weapon.headshotRate, 0)}</td>
                <td>{percent(weapon.hipfireRate ?? null, 0)}</td>
                <td>{weapon.rangeClass ? rangeLabel(weapon.rangeClass) : "–"}</td>
                <td>{weapon.indices?.control ?? "–"}</td>
                <td>{ttkLabel(weapon.ttk)}</td>
                <td>{integer(weapon.minutes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {found.length === 0 && (
        <p className="notice">Nenhuma arma com &quot;{search}&quot; no nome.</p>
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
            {first + 1}–{first + visible.length} de {found.length} armas
          </span>
        </nav>
      )}
    </>
  );
}
