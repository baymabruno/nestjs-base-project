"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { LinkPending } from "@/components/link-pending";
import { typeLabel, type MetaWindow, type Weapon } from "@/lib/battlefield6";
import { decimal, integer, percent, ttkLabel } from "@/lib/format";
import { sortRows, toggleSort, type SortRule } from "@/lib/sorting";
import { matchesName } from "@/lib/table-view";

type SortKey =
  | "weapon"
  | "usageRate"
  | "pickRate"
  | "kpm"
  | "accuracy"
  | "headshotRate"
  | "rpm"
  | "ttk"
  | "minutes";

const COLUMNS: { key: SortKey; label: string; title: string }[] = [
  { key: "weapon", label: "Arma", title: "Nota (0 a 99) e tier, a arma e o tipo" },
  {
    key: "usageRate",
    label: "Uso",
    title: "Parcela do tempo equipado de todas as armas da amostra",
  },
  {
    key: "pickRate",
    label: "Pick rate",
    title:
      "Jogadores que usaram a arma por 3 minutos ou mais / jogadores ativos na janela",
  },
  { key: "kpm", label: "KPM", title: "Kills por minuto com a arma equipada" },
  { key: "accuracy", label: "Precisão", title: "Tiros acertados / disparados" },
  {
    key: "headshotRate",
    label: "Headshot",
    title: "Kills com tiro na cabeça / kills",
  },
  { key: "rpm", label: "RPM", title: "Cadência de tiro (Sym.gg)" },
  {
    key: "ttk",
    label: "TTK 10 m",
    title:
      "Tempo para abater a 10 metros, todos os tiros no corpo (Sym.gg); menor é melhor",
  },
  {
    key: "minutes",
    label: "Minutos",
    title: "Minutos com a arma equipada na janela, somando os jogadores",
  },
];

const valueOf = (weapon: Weapon, key: SortKey): number | string | null =>
  key === "weapon" ? weapon.name : weapon[key];

/**
 * Weapons of the Battlefield 6 page, with multi-column sorting; the ones
 * without a score (small sample) come last in the default order
 */
export function WeaponTable({
  weapons,
  window,
}: {
  weapons: Weapon[];
  window: MetaWindow;
}) {
  const query = window === "7d" ? "" : `?window=${window}`;
  // empty: the order of the API (score, highest first)
  const [rules, setRules] = useState<SortRule<SortKey>[]>([]);
  const [search, setSearch] = useState("");

  const sorted = useMemo(
    () => sortRows(weapons, rules, valueOf),
    [weapons, rules],
  );
  const placeOf = useMemo(
    () => new Map(sorted.map((weapon, index) => [weapon.id, index + 1])),
    [sorted],
  );
  const found = sorted.filter((weapon) => matchesName(weapon.name, search));

  return (
    <>
      <div className="table-toolbar">
        <input
          className="table-search"
          type="search"
          placeholder="Buscar arma"
          aria-label="Buscar arma pelo nome"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      <div className="table-wrap">
        <table className="hero-table weapon-table">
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
                      onClick={() =>
                        setRules((rules) => toggleSort(rules, column.key))
                      }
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
            {found.map((weapon) => (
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
                    {weapon.image && (
                      <Image
                        unoptimized
                        src={weapon.image}
                        alt=""
                        width={72}
                        height={36}
                        className="weapon-thumb"
                      />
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
                <td>{decimal(weapon.kpm)}</td>
                <td>{percent(weapon.accuracy)}</td>
                <td>{percent(weapon.headshotRate, 0)}</td>
                <td>{weapon.rpm === null ? "–" : integer(weapon.rpm)}</td>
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
    </>
  );
}
