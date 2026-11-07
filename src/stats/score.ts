// Score (0 to 99) and tier of the heroes, calibrated on the D2PT Rating of
// the Dota2ProTracker meta page (13 heroes of the All Roles table, 7000+ MMR,
// within 2 points on average): the win rate, pulled to 50% in small samples,
// and the contest rate (picked or banned), each point of it worth less the
// higher it already is

// the win rate counts as if the hero had this many more matches at 50%, so a
// small sample does not reach the top by chance
const PRIOR_MATCHES = 1000;
// points per percentage point of win rate above 50%
const WIN_RATE_WEIGHT = 6.26;
// points per unit of the natural logarithm of the contest rate (in %)
const CONTEST_WEIGHT = 26.5;
const OFFSET = -47.3;
// contest rates below 1% count as 1% (the logarithm of 0 has no value)
const MIN_CONTEST = 1;
// the best possible score: always 2 digits
const MAX_SCORE = 99;
// lowest score of each tier (D2PT: 62 is A, 60 is B)
const TIERS = [
  [80, 'S'],
  [61, 'A'],
  [50, 'B'],
  [35, 'C'],
] as const;

export type Tier = 'S' | 'A' | 'B' | 'C' | 'D';

export const tierOf = (score: number): Tier =>
  TIERS.find(([minimum]) => score >= minimum)?.[1] ?? 'D';

interface ScoreInput {
  /** 0 to 1 */
  winRate: number;
  /** 0 to 1: picked or banned */
  contestRate: number;
  matches: number;
}

/** The score before the limits, in the scale of the D2PT Rating */
export function rawScore({ winRate, contestRate, matches }: ScoreInput) {
  const winRateAbove50 =
    ((winRate * 100 - 50) * matches) / (matches + PRIOR_MATCHES);
  const contest = Math.max(MIN_CONTEST, contestRate * 100);
  return (
    OFFSET +
    WIN_RATE_WEIGHT * winRateAbove50 +
    CONTEST_WEIGHT * Math.log(contest)
  );
}

const clamp = (score: number) =>
  Math.max(0, Math.min(MAX_SCORE, Math.round(score)));

/**
 * Adds the score and the tier to each hero and sorts them, highest score
 * first (ties: more matches first). All roles: the calibrated score. In a
 * role (relative), the scores are stretched among the heroes of the role, the
 * best one at 99, as the role tables of Dota2ProTracker do.
 */
export function scoreHeroes<T extends ScoreInput>(
  heroes: T[],
  { relative = false }: { relative?: boolean } = {},
): (T & { score: number; tier: Tier })[] {
  const raw = heroes.map(rawScore);
  const lowest = Math.min(...raw);
  const highest = Math.max(...raw);
  const scale = (value: number) =>
    !relative
      ? value
      : highest > lowest
        ? (MAX_SCORE * (value - lowest)) / (highest - lowest)
        : MAX_SCORE;
  return heroes
    .map((hero, index) => {
      const score = clamp(scale(raw[index]));
      return { ...hero, score, tier: tierOf(score) };
    })
    .sort((a, b) => b.score - a.score || b.matches - a.matches);
}
