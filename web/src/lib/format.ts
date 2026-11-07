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

/** Whether the item is boots (the plain Boots of Speed included) */
export const isBoots = (name: string) => name === "boots" || BOOTS.has(name);

/** Whether the item is upgraded boots (not the plain Boots of Speed) */
export const isUpgradedBoots = (name: string) => BOOTS.has(name);

/** Icon of the talent tree of the Dota 2 client, on the Steam CDN */
export const talentTreeIcon = `${STEAM_CDN}/apps/dota2/images/dota_react/icons/talents.svg`;

/** Ability icon on the Steam CDN (talents have none) */
export const abilityImage = (name: string) =>
  `${STEAM_CDN}/apps/dota2/images/dota_react/abilities/${name}.png`;

const decimals = [0, 1].map(
  (digits) =>
    new Intl.NumberFormat("pt-BR", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }),
);

/** 0.564 -> "56,4%" (digits: 0 or 1) */
export const percent = (value: number | null, digits: 0 | 1 = 1) =>
  value === null ? "–" : `${decimals[digits].format(value * 100)}%`;

/** Difference in percentage points, with the sign: 0.012 -> "+1,2 p.p." */
export const points = (value: number) =>
  `${value > 0 ? "+" : ""}${decimals[1].format(value * 100)} p.p.`;

/** 0.33 -> "0,33" */
export const decimal = (value: number, digits = 2) =>
  new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);

/** Time to kill: "283 ms", "1 tiro" when one shot kills, "–" when unknown */
export const ttkLabel = (ms: number | null | undefined) =>
  ms === null || ms === undefined
    ? "–"
    : ms === 0
      ? "1 tiro"
      : `${new Intl.NumberFormat("pt-BR").format(Math.round(ms))} ms`;

export const integer = (value: number) =>
  new Intl.NumberFormat("pt-BR").format(Math.round(value));

/** Seconds -> "12:30" (negative: before the horn, "-0:45") */
export const gameTime = (seconds: number) => {
  const sign = seconds < 0 ? "-" : "";
  const total = Math.abs(Math.round(seconds));
  return `${sign}${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

/**
 * Period of the statistics: public matches of the last hours, pro matches of
 * the whole patch
 */
export const periodLabel = (
  source: "pro" | "public" | undefined,
  publicHours: number,
  patch: string | undefined,
) => {
  const pro = patch ?? "atual";
  if (source === "pro") return `Patch ${pro}`;
  if (source === "public") return `Últimas ${publicHours} h`;
  return `${publicHours} h (públicas) · patch ${pro} (pro)`;
};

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

/** "2026-10-05" -> "05/10" */
export const shortDay = (day: string) =>
  `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** "11/10 23:11", in Brasília time */
export const dateTime = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  })
    .format(new Date(iso))
    .replace(",", "");
