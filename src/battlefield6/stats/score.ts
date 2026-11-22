// Score of the Battlefield 6 weapons (docs/BATTLEFIELD-6.md): a strong weapon
// is used a lot AND kills fast, the same idea of the Dota 2 score with the
// usage in place of the draft priority and the kills per minute in place of
// the win rate (a weapon does not win matches).

/**
 * Minutes at the average kills per minute added to each weapon: a weapon
 * used for a few minutes may kill fast by luck, so it counts as if it had
 * 5 more hours at the average (the 1,000 matches at 50% of the Dota score)
 */
export const PRIOR_MINUTES = 300;

/**
 * Weight of the kills per minute against the usage: 25% above the average
 * KPM counts as much as about 2.7 times the usage (one unit of ln)
 */
export const KPM_WEIGHT = 4;

/** Kills per minute pulled toward the average by PRIOR_MINUTES */
export const adjustedKpm = (
  kills: number,
  minutes: number,
  meanKpm: number,
): number => (kills + PRIOR_MINUTES * meanKpm) / (minutes + PRIOR_MINUTES);

/**
 * Score before the stretch: ln of the usage (share of the time equipped, in
 * %) plus the adjusted KPM above or below the average
 */
export function rawScore(
  usagePercent: number,
  adjusted: number,
  meanKpm: number,
): number {
  const kpm = meanKpm > 0 ? adjusted / meanKpm - 1 : 0;
  return Math.log(Math.max(usagePercent, 1e-6)) + KPM_WEIGHT * kpm;
}

/**
 * Stretches the scores between 0 (the lowest) and 99 (the highest), as the
 * roles of Dota 2: a score compares the weapons of the same list
 */
export function stretchScores(raw: number[]): number[] {
  if (raw.length === 0) return [];
  const min = Math.min(...raw);
  const max = Math.max(...raw);
  if (max === min) return raw.map(() => 50);
  return raw.map((value) => Math.round(((value - min) / (max - min)) * 99));
}

export type Tier = 'S' | 'A' | 'B' | 'C' | 'D';

/** Tier of a score: the same scale of Dota 2 (docs/CALCULOS.md, "O tier") */
export function tierOf(score: number): Tier {
  if (score >= 80) return 'S';
  if (score >= 61) return 'A';
  if (score >= 50) return 'B';
  if (score >= 35) return 'C';
  return 'D';
}
