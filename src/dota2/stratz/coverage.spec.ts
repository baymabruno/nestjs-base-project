import { coversEnough, heroCount } from './coverage.js';

describe('heroCount', () => {
  it('counts each hero once', () => {
    expect(heroCount([{ heroId: 1 }, { heroId: 1 }, { heroId: 2 }])).toBe(2);
    expect(heroCount([])).toBe(0);
  });
});

describe('coversEnough', () => {
  it('fills an empty table', () => {
    expect(coversEnough(1, 0)).toBe(true);
  });

  it('never replaces a table with nothing', () => {
    expect(coversEnough(0, 0)).toBe(false);
    expect(coversEnough(0, 120)).toBe(false);
  });

  it('replaces only with at least half of the heroes stored', () => {
    expect(coversEnough(60, 120)).toBe(true);
    expect(coversEnough(126, 120)).toBe(true);
    // the first days of a patch: STRATZ with 4 heroes
    expect(coversEnough(4, 120)).toBe(false);
  });
});
