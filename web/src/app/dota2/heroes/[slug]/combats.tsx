"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { Swords } from "lucide-react";
import { LinkPending } from "@/components/link-pending";
import type { Matchup } from "@/games/dota2/api";
import { heroIcon, heroSlug } from "@/games/dota2/format";
import { integer, percent } from "@/lib/format";
import { HeroPanel } from "./hero-panel";

// heroes on each side
const SHOWN = 5;

type View = "against" | "with";

const VIEWS: { value: View; label: string }[] = [
  { value: "against", label: "Contra" },
  { value: "with", label: "Com" },
];

/** The difference to the win rate of the hero, in points: "+7,3" */
const delta = (value: number) =>
  `${value > 0 ? "+" : ""}${(value * 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}`;

/**
 * The best and the worst heroes by what the sample supports (the lowest and
 * the highest win rate of the Wilson interval), each side in the order of the
 * difference, from the best to the worst
 */
function pick(matchups: Matchup[]): { best: Matchup[]; worst: Matchup[] } {
  // with few heroes, the sides do not share any
  const shown = Math.min(SHOWN, Math.floor(matchups.length / 2));
  const byDelta = (a: Matchup, b: Matchup) => b.delta - a.delta;
  const best = [...matchups]
    .sort((a, b) => b.winRateLow - a.winRateLow)
    .slice(0, shown)
    .sort(byDelta);
  const worst = [...matchups]
    .sort((a, b) => a.winRateHigh - b.winRateHigh)
    .slice(0, shown)
    .sort(byDelta);
  return { best, worst };
}

/**
 * A side of the matchups: the icon of each hero and the win rate against (or
 * with) it, in a bar and in numbers; the difference and the matches in the
 * tooltip
 */
function Side({
  heroes,
  word,
  linkSuffix,
}: {
  heroes: Matchup[];
  word: string;
  linkSuffix: string;
}) {
  return (
    <ol className="combat-side">
      {heroes.map((matchup) => (
        <li key={matchup.id}>
          <Link
            href={`/dota2/heroes/${heroSlug(matchup.name)}${linkSuffix}`}
            title={`${matchup.localizedName}: ${delta(matchup.delta)} p.p. ${word} ele (${percent(matchup.winRate)} de win rate em ${integer(matchup.matches)} partidas)`}
          >
            <Image
              unoptimized
              src={heroIcon(matchup.name)}
              alt={matchup.localizedName}
              width={32}
              height={32}
            />
            <span className="combat-bar" aria-hidden="true">
              <span style={{ width: `${matchup.winRate * 100}%` }} />
            </span>
            <span className="combat-rate">{percent(matchup.winRate)}</span>
            <LinkPending />
          </Link>
        </li>
      ))}
    </ol>
  );
}

/**
 * The matchups of the hero, a panel of the head: the 5 heroes it does best
 * and the 5 it does worst against (or with), by the difference to its win
 * rate
 */
export function Combats({
  heroWinRate,
  enemies,
  allies,
  linkSuffix,
}: {
  heroWinRate: number;
  enemies: Matchup[];
  allies: Matchup[];
  /** the end of the links to the heroes ("/7d"), "" for none */
  linkSuffix: string;
}) {
  const [view, setView] = useState<View>("against");
  const { best, worst } = pick(view === "against" ? enemies : allies);
  const word = view === "against" ? "contra" : "com";

  return (
    <HeroPanel
      title="Combates"
      className="hero-panel-combats"
      icon={<Swords className="title-icon" aria-hidden="true" />}
      source={{
        label: "24h · todas",
        detail: `Todas as funções: partidas públicas Immortal das últimas 24 horas (OpenDota). Os heróis ${word} quem ele mais e menos vence, pelo que a amostra garante, comparados à win rate geral dele (${percent(heroWinRate)}). Passe o mouse num herói para ver a diferença, a win rate e as partidas.`,
      }}
      action={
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
      }
    >
      {best.length === 0 ? (
        <p className="muted combat-empty">Amostra insuficiente.</p>
      ) : (
        <div className="combat-row">
          <div className="combat-group good">
            <h3>Melhor {word}</h3>
            <Side heroes={best} word={word} linkSuffix={linkSuffix} />
          </div>
          <span className="combat-divider" aria-hidden="true" />
          <div className="combat-group bad">
            <h3>Pior {word}</h3>
            <Side heroes={worst} word={word} linkSuffix={linkSuffix} />
          </div>
        </div>
      )}
    </HeroPanel>
  );
}
