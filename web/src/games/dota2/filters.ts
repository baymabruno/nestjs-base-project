import type { Bracket, Position, RolePeriod, Source } from "@/games/dota2/api";
import { PERIOD_DAYS } from "@/games/dota2/format";
import { parseSegments, segmentsPath } from "@/lib/path-filters";

// Filters of the meta and hero pages, kept in the path of the URL

// the site shows the public Immortal matches (the database keeps only them;
// the pro ones get a page of their own) of every hero
const SOURCE: Source = "public";
const BRACKET: Bracket = "immortal";
const MIN_MATCHES = 1;

/** Periods of the data by role (STRATZ), in the order of the tabs */
export const ROLE_PERIODS = Object.keys(PERIOD_DAYS) as RolePeriod[];
const DEFAULT_PERIOD: RolePeriod = "1d";

export interface Filters {
  /** always the public matches */
  source: Source;
  /** always Immortal */
  bracket: Bracket;
  /** always every hero */
  minMatches: number;
  /**
   * selected role (empty: the default of the page, Carry on the meta page and
   * the most played role on the hero page)
   */
  role?: Position;
  /** period of the data by role: the latest day (default), 7 or 14 days */
  period: RolePeriod;
}

type SearchParams = Record<string, string | string[] | undefined>;

/** The roles in the path, by position (1 carry ... 5 hard support) */
export const ROLE_SLUGS = [
  "carry",
  "mid",
  "offlane",
  "support",
  "hard-support",
] as const;

// the filters of the path, in its order: /dota2/meta/mid/7d (the latest day,
// the default period, is left out)
const GROUPS = {
  role: ROLE_SLUGS,
  period: ["7d", "14d"] as const satisfies readonly RolePeriod[],
};

const defaults = (): Filters => ({
  source: SOURCE,
  bracket: BRACKET,
  minMatches: MIN_MATCHES,
  role: undefined,
  period: DEFAULT_PERIOD,
});

/**
 * Reads the filters from the segments of the path after the page (e.g.
 * ["mid", "7d"]); null when a segment is not a role or a period (404)
 */
export function parseFilters(segments?: string[]): Filters | null {
  const values = parseSegments(GROUPS, segments);
  if (!values) return null;
  return {
    ...defaults(),
    role: values.role
      ? ((ROLE_SLUGS.indexOf(values.role) + 1) as Position)
      : undefined,
    period: values.period ?? DEFAULT_PERIOD,
  };
}

/**
 * The filters of an older link in the query (?role=2&period=7d), to redirect
 * it to the path; null when it has none
 */
export function legacyFilters(params: SearchParams): Filters | null {
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  const role = first(params.role);
  const period = first(params.period);
  if (role === undefined && period === undefined) return null;
  const position = Number(role);
  return {
    ...defaults(),
    role: position >= 1 && position <= 5 ? (position as Position) : undefined,
    period: ROLE_PERIODS.find((option) => option === period) ?? DEFAULT_PERIOD,
  };
}

/** URL of a page (e.g. /dota2/meta) with some filters changed */
export function filterHref(
  path: string,
  filters: Filters,
  change: Partial<Filters>,
): string {
  const next = { ...filters, ...change };
  return segmentsPath(path, GROUPS, {
    role: next.role ? ROLE_SLUGS[next.role - 1] : undefined,
    period: next.period === "1d" ? undefined : next.period,
  });
}
