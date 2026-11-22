// Filters of a page kept in the path (friendly URLs): each segment is a value
// of one group, in any order, e.g. /dota2/meta/mid/7d. The order of the
// groups gives the canonical path.

/** The values of each group of filters, in the order of the path */
export type FilterGroups = Record<string, readonly string[]>;

/** The value chosen in each group (absent: the default of the page) */
export type FilterValues<G extends FilterGroups> = {
  [K in keyof G]?: G[K][number];
};

/**
 * Reads the segments of the path: each one must be a value of a group, at
 * most one per group; null otherwise (the page answers 404)
 */
export function parseSegments<G extends FilterGroups>(
  groups: G,
  segments: string[] = [],
): FilterValues<G> | null {
  const values: Record<string, string> = {};
  for (const segment of segments) {
    const group = Object.keys(groups).find((key) =>
      groups[key].includes(segment),
    );
    if (!group || group in values) return null;
    values[group] = segment;
  }
  return values as FilterValues<G>;
}

/** The path with the values, in the order of the groups */
export function segmentsPath<G extends FilterGroups>(
  base: string,
  groups: G,
  values: FilterValues<G>,
): string {
  const segments = Object.keys(groups).flatMap((key) => {
    const value = values[key];
    return value ? [value] : [];
  });
  return [base, ...segments].join("/");
}
