import {
  DEFAULT_WINDOW,
  RANGES,
  WEAPON_TYPES,
  WINDOWS,
  type MetaWindow,
  type Range,
} from "@/games/battlefield6/api";
import { parseSegments, segmentsPath } from "@/lib/path-filters";

// Filters of the weapon pages, kept in the path of the URL:
// /battlefield-6/24h/short/smgs (the current base, the default window, is
// left out)

const BASE = "/battlefield-6";

const WINDOW_SEGMENTS = WINDOWS.map((item) => item.value).filter(
  (value) => value !== DEFAULT_WINDOW,
);
const GROUPS = {
  window: WINDOW_SEGMENTS,
  range: RANGES.map((item) => item.value),
  type: WEAPON_TYPES.map((item) => item.value),
};

/** The window, the range and the type of weapon of the page */
export interface WeaponFilters {
  window: MetaWindow;
  range?: Range;
  /** a type of weapon, e.g. smgs */
  type?: WeaponType;
}

/** The types of weapon in the path (WEAPON_TYPES), e.g. smgs */
export type WeaponType = (typeof WEAPON_TYPES)[number]["value"];

type SearchParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

/** Reads the filters of the path; null when a segment is unknown (404) */
export function parseWeaponFilters(segments?: string[]): WeaponFilters | null {
  const values = parseSegments(GROUPS, segments);
  if (!values) return null;
  return {
    window: values.window ?? DEFAULT_WINDOW,
    range: values.range,
    type: values.type,
  };
}

/**
 * The filters of an older link in the query (?window=24h&range=short&type=
 * smgs), to redirect it to the path; null when it has none
 */
export function legacyWeaponFilters(params: SearchParams): WeaponFilters | null {
  const window = first(params.window);
  const range = first(params.range);
  const type = first(params.type);
  if (window === undefined && range === undefined && type === undefined) {
    return null;
  }
  return {
    window: WINDOWS.find((item) => item.value === window)?.value ?? DEFAULT_WINDOW,
    range: RANGES.find((item) => item.value === range)?.value,
    type: WEAPON_TYPES.find((item) => item.value === type)?.value,
  };
}

/** The weapons page with the filters: the defaults stay out */
export const weaponsHref = ({ window, range, type }: WeaponFilters) =>
  segmentsPath(BASE, GROUPS, {
    window: window === DEFAULT_WINDOW ? undefined : window,
    range,
    type,
  });

/** The page of a weapon in the window: /battlefield-6/weapons/m433/7d */
export const weaponHref = (slug: string, window: MetaWindow) =>
  `${BASE}/weapons/${slug}${window === DEFAULT_WINDOW ? "" : `/${window}`}`;

/** The window of the page of a weapon; null when the segments are not one */
export function parseWeaponWindow(segments: string[] = []): MetaWindow | null {
  if (segments.length === 0) return DEFAULT_WINDOW;
  if (segments.length > 1) return null;
  return WINDOW_SEGMENTS.find((value) => value === segments[0]) ?? null;
}
