import { localeTags, type Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";

const STEAM_CDN = "https://cdn.cloudflare.steamstatic.com";

/** URL path of a hero page, from the internal name: /heroes/antimage */
export const heroSlug = (name: string) => name.replace("npc_dota_hero_", "");

/** Hero portrait on the Steam CDN, from the internal name (npc_dota_hero_x) */
export const heroImage = (name: string) =>
  `${STEAM_CDN}/apps/dota2/images/dota_react/heroes/${heroSlug(name)}.png`;

/** Item icon on the Steam CDN; every recipe uses the same image */
export const itemImage = (name: string) =>
  `${STEAM_CDN}/apps/dota2/images/dota_react/items/${name.startsWith("recipe_") ? "recipe" : name}.png`;

/** Ability icon on the Steam CDN (talents have none) */
export const abilityImage = (name: string) =>
  `${STEAM_CDN}/apps/dota2/images/dota_react/abilities/${name}.png`;

// numbers and dates of each language: 56,4% and 05/10 in Portuguese, 56.4%
// and 10/05 in English
function createFormat(locale: Locale) {
  const tag = localeTags[locale];
  const decimals = [0, 1].map(
    (digits) =>
      new Intl.NumberFormat(tag, {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }),
  );
  const integers = new Intl.NumberFormat(tag);
  // Brasília time in Portuguese; UTC, labeled, in the other languages
  const timeZone = locale === "pt" ? "America/Sao_Paulo" : "UTC";
  const dates = new Intl.DateTimeFormat(tag, {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  });
  return {
    /** 0.564 -> "56,4%" (digits: 0 or 1) */
    percent: (value: number | null, digits: 0 | 1 = 1) =>
      value === null ? "–" : `${decimals[digits].format(value * 100)}%`,
    /** Difference in percentage points, with the sign: 0.012 -> "+1,2 p.p." */
    points: (value: number) =>
      `${value > 0 ? "+" : ""}${decimals[1].format(value * 100)} ${POINTS[locale]}`,
    integer: (value: number) => integers.format(Math.round(value)),
    /** "2026-10-05" -> "05/10" ("10/05" in English) */
    shortDay: (day: string) => {
      const [, month, date] = day.split("-");
      return locale === "en" ? `${month}/${date}` : `${date}/${month}`;
    },
    /** "11/10 23:11" in Brasília time, "10/11 02:11 UTC" in English */
    dateTime: (iso: string) => {
      const text = dates.format(new Date(iso)).replace(",", "");
      return timeZone === "UTC" ? `${text} UTC` : text;
    },
  };
}

/** Unit of the percentage points */
export const POINTS: Record<Locale, string> = {
  pt: "p.p.",
  en: "pp",
  es: "p.p.",
};

export type Format = ReturnType<typeof createFormat>;

const formats = new Map<Locale, Format>();

/** The number and date formats of a language (created once) */
export function getFormat(locale: Locale): Format {
  let format = formats.get(locale);
  if (!format) {
    format = createFormat(locale);
    formats.set(locale, format);
  }
  return format;
}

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
  t: Dictionary["format"],
  source: "pro" | "public" | undefined,
  publicHours: number,
  patch: string | undefined,
) => {
  const pro = patch ?? t.currentPatch;
  if (source === "pro") return fill(t.patch, { patch: pro });
  if (source === "public") return fill(t.lastHours, { hours: publicHours });
  return fill(t.mixedPeriod, { hours: publicHours, patch: pro });
};

/** Rank brackets of the STRATZ data (by role): empty means both */
export const bracketLabel = (
  t: Dictionary["format"],
  bracket: "divine" | "immortal" | undefined,
) =>
  bracket === "divine"
    ? "Divine"
    : bracket === "immortal"
      ? "Immortal"
      : t.divineAndImmortal;

/**
 * Score shown (0 to 99): the API already caps it, and this keeps an older
 * cached answer (the best hero at 100) from breaking the layout
 */
export const scoreLabel = (score: number) => Math.min(99, score);
