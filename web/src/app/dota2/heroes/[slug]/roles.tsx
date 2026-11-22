import Image from "next/image";
import type { HeroLane, HeroRoles, Position } from "@/games/dota2/api";
import { heroIcon } from "@/games/dota2/format";

export const ROLE_NAMES = [
  "Carry",
  "Mid",
  "Offlane",
  "Support",
  "Hard Support",
];

// roles shown: more than 100 matches, the cut of the scores (MIN_ROLE_MATCHES
// of the API); the role selected is always shown
const MIN_ROLE_MATCHES = 101;

// the mid lanes alone: it lists the opponents it beats, not partners
const SOLO_LANE: Position = 2;

// how the lanes ended: the large wins and losses count as wins and losses
export const LANE_RESULTS: {
  title: string;
  mark: string;
  className: string;
  value: (lane: HeroLane) => number;
}[] = [
  {
    title: "Vitória",
    mark: "V",
    className: "good",
    value: (lane) => lane.stompWin + lane.win,
  },
  {
    title: "Empate",
    mark: "E",
    className: "even",
    value: (lane) => lane.draw,
  },
  {
    title: "Derrota",
    mark: "D",
    className: "bad",
    value: (lane) => lane.loss + lane.stompLoss,
  },
];

/**
 * The roles shown in the buttons of the head: more than MIN_ROLE_MATCHES
 * matches, and always the role selected
 */
export function visibleRoles(roles: HeroRoles, selected: Position) {
  return roles.positions.filter(
    (role) => role.matches >= MIN_ROLE_MATCHES || role.position === selected,
  );
}

/**
 * The heroes of the lane: the partners the hero wins most with or, in the
 * mid, the opponents it beats most
 */
export function LaneHeroes({
  lane,
  position,
}: {
  lane: HeroLane;
  position: Position;
}) {
  const solo = position === SOLO_LANE;
  const heroes = solo ? lane.strongAgainst : lane.partners;
  if (heroes.length === 0) return null;
  return (
    <div className="hero-banner-heroes">
      <span>{solo ? "Mais forte contra" : "Parceiros sugeridos"}</span>
      <div>
        {heroes.map((hero) => (
          <Image
            unoptimized
            key={hero.id}
            src={heroIcon(hero.name)}
            alt={hero.localizedName}
            title={hero.localizedName}
            width={32}
            height={32}
          />
        ))}
      </div>
    </div>
  );
}
