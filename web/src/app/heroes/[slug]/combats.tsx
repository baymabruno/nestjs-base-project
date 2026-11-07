"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { LinkPending } from "@/components/link-pending";
import type { Matchup } from "@/lib/api";
import { heroImage, heroSlug, integer, percent } from "@/lib/format";

// heroes in each list
const SHOWN = 5;

type View = "against" | "with";

const VIEWS: { value: View; label: string; prefix: string }[] = [
  { value: "against", label: "Contra", prefix: "Contra" },
  { value: "with", label: "Com", prefix: "Com" },
];

/** The difference to the win rate of the hero: "+12,7 p.p." */
const delta = (value: number) =>
  `${value > 0 ? "+" : ""}${(value * 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} p.p.`;

interface Ranked {
  rank: number;
  matchup: Matchup;
}

/**
 * The best and the worst heroes by what the sample supports (the lowest and
 * the highest win rate of the Wilson interval), each with its place among all
 * of them; the worst list ends with the last place
 */
function rank(matchups: Matchup[]): { best: Ranked[]; worst: Ranked[] } {
  const total = matchups.length;
  // with few heroes, the lists do not share any
  const shown = Math.min(SHOWN, Math.floor(total / 2));
  // chosen by what the sample supports, shown in the order of the difference
  const byDelta = (a: Matchup, b: Matchup) => b.delta - a.delta;
  const best = [...matchups]
    .sort((a, b) => b.winRateLow - a.winRateLow)
    .slice(0, shown)
    .sort(byDelta)
    .map((matchup, index) => ({ rank: index + 1, matchup }));
  const worst = [...matchups]
    .sort((a, b) => a.winRateHigh - b.winRateHigh)
    .slice(0, shown)
    .sort(byDelta)
    .map((matchup, index) => ({ rank: total - shown + index + 1, matchup }));
  return { best, worst };
}

function List({
  title,
  rows,
  prefix,
  tone,
}: {
  title: string;
  rows: Ranked[];
  prefix: string;
  tone: "good" | "bad";
}) {
  return (
    <section className={`combat-list ${tone}`}>
      <h3>{title}</h3>
      {rows.length === 0 ? (
        <p className="muted">Amostra insuficiente.</p>
      ) : (
        <ol>
          {rows.map(({ rank, matchup }) => (
            <li key={matchup.id}>
              <Link
                href={`/heroes/${heroSlug(matchup.name)}`}
                title={`${percent(matchup.winRate)} de win rate em ${integer(matchup.matches)} partidas`}
              >
                <span className="combat-rank">{rank}</span>
                <span className="combat-text">
                  <strong>{matchup.localizedName}</strong>
                  <span>
                    {prefix}:{" "}
                    <span className={matchup.delta >= 0 ? "good" : "bad"}>
                      {delta(matchup.delta)}
                    </span>
                  </span>
                </span>
                <Image
                  unoptimized
                  src={heroImage(matchup.name)}
                  alt=""
                  width={72}
                  height={40}
                />
                <LinkPending />
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/**
 * The matchups of the hero: the heroes it does best and worst against (or
 * with), by the difference to its win rate
 */
export function Combats({
  heroWinRate,
  enemies,
  allies,
}: {
  heroWinRate: number;
  enemies: Matchup[];
  allies: Matchup[];
}) {
  const [view, setView] = useState<View>("against");
  const current = VIEWS.find((other) => other.value === view) ?? VIEWS[0];
  const { best, worst } = rank(view === "against" ? enemies : allies);
  const word = view === "against" ? "contra" : "com";

  return (
    <div className="card combats">
      <div className="card-head">
        <h2>Combates</h2>
        <div className="toggle" role="group" aria-label="Combates">
          {VIEWS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={view === option.value}
              onClick={() => setView(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
      <div className="combat-lists">
        <List
          title={`Melhor ${word}`}
          rows={best}
          prefix={current.prefix}
          tone="good"
        />
        <List
          title={`Pior ${word}`}
          rows={worst}
          prefix={current.prefix}
          tone="bad"
        />
      </div>
      <p className="hint combat-note">
        A diferença, em pontos percentuais, entre a win rate {word} cada herói e
        a win rate geral do herói ({percent(heroWinRate)}); o número é a posição
        entre os heróis, pelo que a amostra garante. Passe o mouse num herói
        para ver a win rate e as partidas.
      </p>
    </div>
  );
}
