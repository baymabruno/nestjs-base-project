"use client";

import Image from "next/image";
import { useState } from "react";
import { Backpack } from "lucide-react";
import { SourceTag } from "@/games/dota2/components/source-tag";
import type { RoleItem, RoleTimedItem } from "@/games/dota2/api";
import { integer, percent } from "@/lib/format";
import { isUpgradedBoots, itemImage } from "@/games/dota2/format";

// items in each group of the strip: 2 rows of 6
const PER_GROUP = 12;
const EARLY_END = 15 * 60;
const MID_END = 35 * 60;

type Metric = "winRate" | "matches";

const rateClass = (rate: number) =>
  rate >= 0.53 ? "good" : rate <= 0.47 ? "bad" : "";

const minutes = (seconds: number) => `${Math.round(seconds / 60)} min`;

/** Final items, with the upgraded boots (not the plain Boots of Speed) */
const isMainItem = (item: RoleTimedItem) =>
  item.isFinal || isUpgradedBoots(item.name);

const tipOf = (item: RoleItem & { avgTime?: number }) =>
  `${item.displayName ?? item.name}: ${percent(item.winRate)} de win rate em ` +
  `${integer(item.matches)} compras` +
  (item.avgTime !== undefined ? `, em média aos ${minutes(item.avgTime)}` : "");

interface Group {
  title: string;
  /** the name in the phase tabs of a phone, when the title is too long */
  tab?: string;
  range?: string;
  items: (RoleItem & { avgTime?: number })[];
}

const byMatches = (a: RoleItem, b: RoleItem) => b.matches - a.matches;

/**
 * The groups of the strip, as in the Dota 2 client: the starting items, then
 * the final items (upgraded boots included) by the average minute of the first
 * purchase, the most bought of each
 */
function groupsOf(starting: RoleItem[], items: RoleTimedItem[]): Group[] {
  const between = (from: number, to: number) =>
    items
      .filter((item) => item.avgTime >= from && item.avgTime < to)
      .sort(byMatches)
      .slice(0, PER_GROUP);
  return [
    {
      title: "Inicial",
      range: "0:00",
      items: [...starting].sort(byMatches).slice(0, PER_GROUP),
    },
    { title: "Início", range: "0:00–15:00", items: between(0, EARLY_END) },
    { title: "Meio", range: "15:00–35:00", items: between(EARLY_END, MID_END) },
    {
      title: "Final de jogo",
      tab: "Final",
      range: "35:00+",
      items: between(MID_END, Infinity),
    },
  ];
}

/**
 * Items of the hero in the role (STRATZ, latest week): a strip in the style
 * of the Dota 2 client (starting items and the items of each phase,
 * with the win rate or the purchases)
 */
export function BuildItems({
  startingItems,
  timings,
  roleName,
}: {
  startingItems: RoleItem[];
  timings: RoleTimedItem[];
  roleName: string;
}) {
  const [metric, setMetric] = useState<Metric>("winRate");
  // on a phone, one phase at a time (the tabs are hidden on wider screens)
  const [phase, setPhase] = useState(0);
  const items = timings.filter(isMainItem);
  const groups = groupsOf(startingItems, items);

  return (
    <div className="card build-items" id="itens">
      <div className="card-head">
        <h2>
          <Backpack className="title-icon" aria-hidden="true" />
          Itens
          <SourceTag
            label="7d · função"
            detail={`Jogando de ${roleName}, em partidas ranqueadas da última semana (STRATZ; Divine e Immortal juntos: o STRATZ não separa os dois nesses dados): os itens iniciais e os itens montados (sem componentes e consumíveis) mais comprados em cada fase, pelo minuto médio da primeira compra. Passe o mouse num item para ver os detalhes.`}
          />
        </h2>
        <div className="toggle" role="group" aria-label="Valor dos itens">
          {(
            [
              ["winRate", "Win rate"],
              ["matches", "Compras"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={metric === value}
              onClick={() => setMetric(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="item-phase-tabs" role="tablist" aria-label="Fase">
        {groups.map((group, index) => (
          <button
            key={group.title}
            type="button"
            role="tab"
            aria-selected={phase === index}
            onClick={() => setPhase(index)}
          >
            {group.tab ?? group.title}
          </button>
        ))}
      </div>
      <div className="item-strip">
        {groups.map((group, index) => (
          <section
            key={group.title}
            className={`item-group${phase === index ? " is-active" : ""}`}
          >
            <header>
              <h3>{group.title}</h3>
              {group.range && <span>{group.range}</span>}
            </header>
            {group.items.length === 0 ? (
              <p className="muted">–</p>
            ) : (
              <ul>
                {group.items.map((item) => (
                  <li key={item.id} title={tipOf(item)}>
                    <Image
                      unoptimized
                      src={itemImage(item.name)}
                      alt={item.displayName ?? item.name}
                      width={44}
                      height={32}
                    />
                    {metric === "winRate" ? (
                      <span className={rateClass(item.winRate)}>
                        {percent(item.winRate, 0)}
                      </span>
                    ) : (
                      <span>{integer(item.matches)}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
