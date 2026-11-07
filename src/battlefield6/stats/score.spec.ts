import {
  adjustedKpm,
  PRIOR_MINUTES,
  rawScore,
  stretchScores,
  tierOf,
} from './score.js';

describe('Battlefield 6 score', () => {
  describe('adjustedKpm', () => {
    it('pulls a weapon with few minutes toward the average', () => {
      // 10 minutes at 2 KPM, average 0.5: almost the average
      expect(adjustedKpm(20, 10, 0.5)).toBeCloseTo(
        (20 + PRIOR_MINUTES * 0.5) / (10 + PRIOR_MINUTES),
      );
      expect(adjustedKpm(20, 10, 0.5)).toBeLessThan(0.6);
    });

    it('barely changes a weapon with many minutes', () => {
      expect(adjustedKpm(100_000, 100_000, 0.5)).toBeCloseTo(0.999, 2);
    });
  });

  describe('rawScore', () => {
    it('grows with the usage and with the kills per minute', () => {
      expect(rawScore(10, 0.5, 0.5)).toBeGreaterThan(rawScore(5, 0.5, 0.5));
      expect(rawScore(5, 0.6, 0.5)).toBeGreaterThan(rawScore(5, 0.5, 0.5));
    });

    it('is ln of the usage at the average KPM', () => {
      expect(rawScore(10, 0.5, 0.5)).toBeCloseTo(Math.log(10));
    });

    it('ignores the KPM without an average and survives a zero usage', () => {
      expect(rawScore(10, 1, 0)).toBeCloseTo(Math.log(10));
      expect(Number.isFinite(rawScore(0, 0.5, 0.5))).toBe(true);
    });
  });

  describe('stretchScores', () => {
    it('puts the lowest at 0 and the highest at 99', () => {
      expect(stretchScores([1, 2, 3])).toEqual([0, 50, 99]);
    });

    it('gives 50 when all are equal and nothing to an empty list', () => {
      expect(stretchScores([4, 4])).toEqual([50, 50]);
      expect(stretchScores([])).toEqual([]);
    });
  });

  it('turns the score into the tier of Dota 2', () => {
    expect([99, 80, 79, 61, 60, 50, 49, 35, 34, 0].map(tierOf)).toEqual([
      'S',
      'S',
      'A',
      'A',
      'B',
      'B',
      'C',
      'C',
      'D',
      'D',
    ]);
  });
});
