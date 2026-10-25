import type { Bracket, Position, Source } from "@/lib/api";

// Filters of the meta and hero pages, kept in the URL

// the site shows the public matches (the pro ones get a page of their own),
// every hero, and starts at the top rank, like the "Pubs 7000+ MMR" tab of
// Dota2ProTracker; "all" in the URL chooses every rank
const SOURCE: Source = "public";
const MIN_MATCHES = 1;
export const DEFAULT_BRACKET: Bracket = "immortal";

export interface Filters {
  /** always the public matches */
  source: Source;
  /** empty: every rank */
  bracket?: Bracket;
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
  const bracketParam = first(params.bracket);
  return {
    source: SOURCE,
    bracket:
      bracketParam === "all"
        ? undefined
        : (oneOf<Bracket>(bracketParam, ["divine", "immortal"]) ?? DEFAULT_BRACKET),
    minMatches: MIN_MATCHES,
    role: role ? (Number(role) as Position) : undefined,
    allRoles: roleParam === "all" || undefined,
  };
}

/** URL of a page (e.g. /meta) with some filters changed */
export function filterHref(path: string, filters: Filters, change: Partial<Filters>): string {
  const next = { ...filters, ...change };
  const params = new URLSearchParams();
  if (next.bracket !== DEFAULT_BRACKET) params.set("bracket", next.bracket ?? "all");
  if (next.role) params.set("role", String(next.role));
  else if (next.allRoles) params.set("role", "all");
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
