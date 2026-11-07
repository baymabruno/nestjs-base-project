import type { Bracket, Position, Source } from "@/lib/api";

// Filters of the meta and hero pages, kept in the URL

// the site shows the public Immortal matches (the database keeps only them;
// the pro ones get a page of their own) of every hero
const SOURCE: Source = "public";
const BRACKET: Bracket = "immortal";
const MIN_MATCHES = 1;

export interface Filters {
  /** always the public matches */
  source: Source;
  /** always Immortal */
  bracket: Bracket;
  /** always every hero */
  minMatches: number;
  /** selected role (empty: all roles, or the default of the page) */
  role?: Position;
  /**
   * all roles chosen explicitly (role=all), on pages whose default is a role,
   * like the hero page (the most played one)
   */
  allRoles?: boolean;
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
  const roleParam = first(params.role);
  const role = oneOf(roleParam, ["1", "2", "3", "4", "5"] as const);
  return {
    source: SOURCE,
    // "all", from older links, is every rank too
    bracket: BRACKET,
    minMatches: MIN_MATCHES,
    role: role ? (Number(role) as Position) : undefined,
    allRoles: roleParam === "all" || undefined,
  };
}

/** URL of a page (e.g. /meta) with some filters changed */
export function filterHref(path: string, filters: Filters, change: Partial<Filters>): string {
  const next = { ...filters, ...change };
  const params = new URLSearchParams();
  if (next.role) params.set("role", String(next.role));
  else if (next.allRoles) params.set("role", "all");
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
