// Score (0 to 99) and tier of the heroes, like the D2PT Rating of the
// Dota2ProTracker meta page, which combines performance and draft priority:
// 70% the percentile of the adjusted win rate and 30% the percentile of the
// contest rate (picked or banned), among the heroes compared

const WIN_RATE_WEIGHT = 0.7;
const DRAFT_WEIGHT = 0.3;
// the best hero would be 100: shown as 99, so the score always has 2 digits
const MAX_SCORE = 99;
// lowest score of each tier
const TIERS = [
  [80, 'S'],
  [65, 'A'],
  [50, 'B'],
  [35, 'C'],
] as const;

export type Tier = 'S' | 'A' | 'B' | 'C' | 'D';

/**
 * Percentile of a value among the values, from 0 (lowest) to 1 (highest);
 * ties share the average position. Unlike min-max scaling, a few extreme
 * heroes do not compress the others.
 */
export const percentile = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return (value: number) => {
    if (sorted.length < 2) return 0.5;
    const below = sorted.filter((other) => other < value).length;
    const equal = sorted.filter((other) => other === value).length;
    return (below + (equal - 1) / 2) / (sorted.length - 1);
  };
};

export const tierOf = (score: number): Tier =>
  TIERS.find(([minimum]) => score >= minimum)?.[1] ?? 'D';

/**
 * Adds the score and the tier to each hero and sorts them, highest score
 * first (ties: more matches first)
 */
export function scoreHeroes<
  T extends { winRateLow: number; contestRate: number; matches: number },
>(heroes: T[]): (T & { score: number; tier: Tier })[] {
  const winRate = percentile(heroes.map((hero) => hero.winRateLow));
  const draft = percentile(heroes.map((hero) => hero.contestRate));
  return heroes
    .map((hero) => {
      const score = Math.min(
        MAX_SCORE,
        Math.round(
          100 *
            (WIN_RATE_WEIGHT * winRate(hero.winRateLow) +
              DRAFT_WEIGHT * draft(hero.contestRate)),
        ),
      );
      return { ...hero, score, tier: tierOf(score) };
    })
    .sort((a, b) => b.score - a.score || b.matches - a.matches);
}
