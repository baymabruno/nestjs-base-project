// Images of the Steam CDN and labels of the Dota 2 pages

import type { Position, RolePeriod } from "./api";

const STEAM_CDN = "https://cdn.cloudflare.steamstatic.com";

/** URL path of a hero page, from the internal name: /dota2/heroes/antimage */
export const heroSlug = (name: string) => name.replace("npc_dota_hero_", "");

/** Hero portrait on the Steam CDN, from the internal name (npc_dota_hero_x) */
export const heroImage = (name: string) =>
  `${STEAM_CDN}/apps/dota2/images/dota_react/heroes/${heroSlug(name)}.png`;

/**
 * Small square icon of the hero (32 x 32, pixel art), on the Steam CDN: shown
 * at 32 px, with `image-rendering: pixelated` (globals.css), so it is never
 * blurred
 */
export const heroIcon = (name: string) =>
  `${STEAM_CDN}/apps/dota2/images/dota_react/heroes/icons/${heroSlug(name)}.png`;

/** Full body render of the hero (1440 x 1440), on the Steam CDN */
export const heroRender = (name: string) =>
  `${STEAM_CDN}/apps/dota2/videos/dota_react/heroes/renders/${heroSlug(name)}.png`;

/** Item icon on the Steam CDN; every recipe uses the same image */
export const itemImage = (name: string) =>
  `${STEAM_CDN}/apps/dota2/images/dota_react/items/${name.startsWith("recipe_") ? "recipe" : name}.png`;

// upgraded boots: STRATZ gives them only the average minute of the purchase
const BOOTS = new Set([
  "power_treads",
  "phase_boots",
  "arcane_boots",
  "tranquil_boots",
  "travel_boots",
  "travel_boots_2",
  "guardian_greaves",
  "boots_of_bearing",
]);

/** Whether the item is upgraded boots (not the plain Boots of Speed) */
export const isUpgradedBoots = (name: string) => BOOTS.has(name);

/** Icon of the talent tree of the Dota 2 client, on the Steam CDN */
export const talentTreeIcon = `${STEAM_CDN}/apps/dota2/images/dota_react/icons/talents.svg`;

/** Ability icon on the Steam CDN (talents have none) */
export const abilityImage = (name: string) =>
  `${STEAM_CDN}/apps/dota2/images/dota_react/abilities/${name}.png`;

/** Rank brackets of the STRATZ data (by role): empty means both */
export const bracketLabel = (bracket: "divine" | "immortal" | undefined) =>
  bracket === "divine"
    ? "Divine"
    : bracket === "immortal"
      ? "Immortal"
      : "Divine e Immortal";

/**
 * Score shown (0 to 99): the API already caps it, and this keeps an older
 * cached answer (the best hero at 100) from breaking the layout
 */
export const scoreLabel = (score: number) => Math.min(99, score);

/** Names of the roles (positions 1 to 5) */
export const ROLE_NAMES = [
  "Carry",
  "Mid",
  "Offlane",
  "Support",
  "Hard Support",
] as const;

/** Name of a role: roleName(1) -> "Carry" */
export const roleName = (position: Position) => ROLE_NAMES[position - 1];

/** Days of each period of the data by role (STRATZ), in the order of the tabs */
export const PERIOD_DAYS = { "1d": 1, "7d": 7, "14d": 14 } as const satisfies Record<
  RolePeriod,
  number
>;

/** The period in a few words, as in its tab: "Último dia", "7 dias" */
export const rolePeriodShort = (period: RolePeriod) =>
  period === "1d" ? "Último dia" : `${PERIOD_DAYS[period]} dias`;

/** The period as a label: "Último dia", "Últimos 7 dias" */
export const rolePeriodLabel = (period: RolePeriod) =>
  period === "1d" ? "Último dia" : `Últimos ${PERIOD_DAYS[period]} dias`;

/**
 * The days of a period (whole UTC days): "21/11", "15 a 21/11" in the same
 * month, "28/10 a 10/11" across two
 */
export const periodDays = (from: string | null, to: string | null) => {
  if (!from || !to) return "";
  const day = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  if (from === to) return day(to);
  return from.slice(0, 7) === to.slice(0, 7)
    ? `${from.slice(8, 10)} a ${day(to)}`
    : `${day(from)} a ${day(to)}`;
};
