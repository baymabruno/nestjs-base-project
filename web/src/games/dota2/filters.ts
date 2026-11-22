import type { Bracket, Position, RolePeriod, Source } from "@/games/dota2/api";

// Filters of the meta and hero pages, kept in the URL

// the site shows the public Immortal matches (the database keeps only them;
// the pro ones get a page of their own) of every hero
const SOURCE: Source = "public";
const BRACKET: Bracket = "immortal";
const MIN_MATCHES = 1;

/** Periods of the data by role (STRATZ), in the order of the tabs */
export const ROLE_PERIODS = [
  { value: "1d", label: "Último dia" },
  { value: "7d", label: "7 dias" },
  { value: "14d", label: "14 dias" },
] as const satisfies readonly { value: RolePeriod; label: string }[];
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

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

const oneOf = <T extends string | number>(
  value: string | undefined,
  options: readonly T[],
): T | undefined => options.find((option) => String(option) === value);

/** Reads the filters from the URL, ignoring invalid values */
export function parseFilters(params: SearchParams): Filters {
  // "all", from older links, is the default role of the page
  const role = oneOf(first(params.role), ["1", "2", "3", "4", "5"] as const);
  const period = oneOf(
    first(params.period),
    ROLE_PERIODS.map((option) => option.value),
  );
  return {
    source: SOURCE,
    bracket: BRACKET,
    minMatches: MIN_MATCHES,
    role: role ? (Number(role) as Position) : undefined,
    period: period ?? DEFAULT_PERIOD,
  };
}

/** URL of a page (e.g. /meta) with some filters changed */
export function filterHref(path: string, filters: Filters, change: Partial<Filters>): string {
  const next = { ...filters, ...change };
  const params = new URLSearchParams();
  if (next.role) params.set("role", String(next.role));
  if (next.period !== DEFAULT_PERIOD) params.set("period", next.period);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
