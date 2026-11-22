// A STRATZ answer may come almost empty (e.g. the first days of a patch, before
// STRATZ has its data): replacing a table with it would erase the data of the
// heroes it left out. A table is replaced only when the answer covers at least
// this share of the heroes the table has now.
export const MIN_HERO_COVERAGE = 0.5;

/** How many heroes the rows cover */
export const heroCount = (rows: { heroId: number }[]) =>
  new Set(rows.map((row) => row.heroId)).size;

/**
 * Whether new rows covering `heroes` heroes may replace a table that covers
 * `storedHeroes` now: never with nothing, always over an empty table
 */
export const coversEnough = (heroes: number, storedHeroes: number) =>
  heroes > 0 && heroes >= storedHeroes * MIN_HERO_COVERAGE;

/** A STRATZ week (unix seconds) in the logs: "2026-11-05", or "current" */
export const weekLabel = (week: number | undefined) =>
  week ? new Date(week * 1000).toISOString().slice(0, 10) : 'current';
