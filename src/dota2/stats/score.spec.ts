import { rawScore, scoreHeroes, tierOf } from './score.js';

// heroes of the All Roles table of Dota2ProTracker (7000+ MMR): matches, win
// rate, contest rate and their D2PT Rating
const D2PT = [
  {
    name: 'Bounty Hunter',
    matches: 7428,
    winRate: 0.557,
    contestRate: 0.479,
    rating: 86,
  },
  {
    name: 'Spirit Breaker',
    matches: 7965,
    winRate: 0.536,
    contestRate: 0.489,
    rating: 79,
  },
  {
    name: 'Invoker',
    matches: 8701,
    winRate: 0.529,
    contestRate: 0.535,
    rating: 75,
  },
  {
    name: 'Phantom Lancer',
    matches: 5546,
    winRate: 0.516,
    contestRate: 0.604,
    rating: 73,
  },
  {
    name: 'Enigma',
    matches: 4410,
    winRate: 0.568,
    contestRate: 0.268,
    rating: 72,
  },
  {
    name: 'Dragon Knight',
    matches: 10870,
    winRate: 0.517,
    contestRate: 0.588,
    rating: 72,
  },
  {
    name: 'Outworld Devourer',
    matches: 8194,
    winRate: 0.517,
    contestRate: 0.719,
    rating: 72,
  },
  {
    name: 'Nyx Assassin',
    matches: 6348,
    winRate: 0.538,
    contestRate: 0.354,
    rating: 67,
  },
  {
    name: 'Slark',
    matches: 8863,
    winRate: 0.512,
    contestRate: 0.529,
    rating: 65,
  },
  {
    name: 'Night Stalker',
    matches: 4517,
    winRate: 0.537,
    contestRate: 0.319,
    rating: 64,
  },
  {
    name: 'Pudge',
    matches: 12461,
    winRate: 0.495,
    contestRate: 0.757,
    rating: 62,
  },
  {
    name: 'Anti-Mage',
    matches: 8485,
    winRate: 0.508,
    contestRate: 0.511,
    rating: 60,
  },
  {
    name: 'Dark Seer',
    matches: 4629,
    winRate: 0.533,
    contestRate: 0.269,
    rating: 57,
  },
];

describe('score', () => {
  it('follows the D2PT Rating of Dota2ProTracker', () => {
    const errors = D2PT.map((hero) => Math.abs(rawScore(hero) - hero.rating));

    // the largest difference among the 13 heroes, and the average
    expect(Math.max(...errors)).toBeLessThan(4);
    expect(
      errors.reduce((sum, error) => sum + error, 0) / errors.length,
    ).toBeLessThan(2);
  });

  it('keeps the order of Dota2ProTracker', () => {
    const heroes = scoreHeroes(D2PT.map((hero, id) => ({ ...hero, id })));

    expect(heroes.slice(0, 2).map((hero) => hero.name)).toEqual([
      'Bounty Hunter',
      'Spirit Breaker',
    ]);
    expect(heroes.at(-1)?.name).toBe('Dark Seer');
  });

  it('gives the tiers from the score', () => {
    expect([80, 79, 61, 60, 50, 35, 34].map(tierOf)).toEqual([
      'S',
      'A',
      'A',
      'B',
      'B',
      'C',
      'D',
    ]);
  });

  it('pulls a small sample to 50%, so it does not reach the top by chance', () => {
    const many = { winRate: 0.54, contestRate: 0.2, matches: 5000 };
    const few = { winRate: 0.6, contestRate: 0.2, matches: 300 };

    expect(rawScore(few)).toBeLessThan(rawScore(many));
  });

  it('values each point of contest less the higher it already is', () => {
    const at = (contestRate: number) =>
      rawScore({ winRate: 0.5, contestRate, matches: 5000 });

    expect(at(0.2) - at(0.1)).toBeGreaterThan(at(0.7) - at(0.6));
  });

  it('keeps the score between 0 and 99', () => {
    const [best, worst] = scoreHeroes([
      { id: 1, winRate: 0.6, contestRate: 0.9, matches: 10000 },
      { id: 2, winRate: 0.4, contestRate: 0, matches: 10000 },
    ]);

    expect(best).toMatchObject({ id: 1, score: 99, tier: 'S' });
    expect(worst).toMatchObject({ id: 2, score: 0, tier: 'D' });
  });

  it('stretches the scores of a role, the best one at 99', () => {
    const heroes = scoreHeroes(
      [
        { id: 1, winRate: 0.52, contestRate: 0.3, matches: 5000 },
        { id: 2, winRate: 0.5, contestRate: 0.1, matches: 5000 },
        { id: 3, winRate: 0.48, contestRate: 0.05, matches: 5000 },
      ],
      { relative: true },
    );

    expect(heroes.map((hero) => [hero.id, hero.score])).toEqual([
      [1, 99],
      [2, expect.any(Number)],
      [3, 0],
    ]);
  });

  it('breaks ties by the matches', () => {
    const heroes = scoreHeroes([
      { id: 1, winRate: 0.5, contestRate: 0.1, matches: 5 },
      { id: 2, winRate: 0.5, contestRate: 0.1, matches: 9 },
    ]);

    expect(heroes.map((hero) => hero.id)).toEqual([2, 1]);
  });
});
