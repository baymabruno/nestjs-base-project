import {
  LONG_FROM_METERS,
  MEDIUM_FROM_METERS,
  effectiveRange,
  handlingValues,
  rangeOfSpec,
  rangeOfType,
  rangeShares,
  rankIndex,
  shotsToKill,
} from './ranges.js';

// real shapes of the Sym.gg data
const m433 = {
  damages: [25, 25, 20, 20, 16.7],
  distances: [0, 21, 21, 75, 75],
  pellets: 1,
};
const sgx = {
  damages: [25, 25, 20, 20, 16.7, 16.7, 14.3, 14.3, 12.5],
  distances: [0, 9, 9, 21, 21, 36, 36, 75, 75],
  pellets: 1,
};
const sniper = { damages: [80, 80], distances: [0, 150], pellets: 1 };
const shotgun = {
  damages: [8.4, 8.4, 7.2, 7.2, 5.6, 5.6, 3.8],
  distances: [0, 8, 9, 15, 16, 30, 31],
  pellets: 16,
};
const third = { damages: [33.4], distances: [0], pellets: 1 };

describe('shotsToKill', () => {
  it('counts the bullets in the body for 100 of health', () => {
    expect(shotsToKill(m433, 10)).toBe(4);
    expect(shotsToKill(m433, 30)).toBe(5);
    expect(shotsToKill(m433, 100)).toBe(6);
  });

  it('keeps 33.4 (a third) at 3 shots', () => {
    expect(shotsToKill(third, 10)).toBe(3);
  });

  it('has no value for shotguns', () => {
    expect(shotsToKill(shotgun, 5)).toBeNull();
  });

  it('has no value without damage', () => {
    expect(shotsToKill({ damages: [0], distances: [0], pellets: 1 }, 5)).toBe(
      null,
    );
  });
});

describe('effectiveRange', () => {
  it('is the farthest distance with as few shots as up close', () => {
    // the drop at 21 m
    expect(effectiveRange(m433)).toBe(20);
    // the drop at 9 m
    expect(effectiveRange(sgx)).toBe(8);
  });

  it('reaches 150 m for a weapon without a drop', () => {
    expect(effectiveRange(sniper)).toBe(150);
  });

  it('is where the pellets of a shotgun start to lose damage', () => {
    // 8.4 up to 8 m, then down to 7.2
    expect(effectiveRange(shotgun)).toBe(8);
  });
});

describe('rangeOfSpec', () => {
  // a weapon whose damage drops from 34 (3 shots) to 25 (4 shots) at a distance
  const dropAt = (meters: number) => ({
    damages: [34, 34, 25],
    distances: [0, meters, meters],
    pellets: 1,
  });

  it('splits by the effective range', () => {
    expect(rangeOfSpec(dropAt(MEDIUM_FROM_METERS))).toBe('short');
    expect(rangeOfSpec(dropAt(MEDIUM_FROM_METERS + 1))).toBe('medium');
    expect(rangeOfSpec(dropAt(LONG_FROM_METERS))).toBe('medium');
    expect(rangeOfSpec(dropAt(LONG_FROM_METERS + 1))).toBe('long');
    expect(rangeOfSpec(m433)).toBe('medium');
    expect(rangeOfSpec(sgx)).toBe('short');
    expect(rangeOfSpec(sniper)).toBe('long');
  });

  it('puts shotguns at short range', () => {
    expect(rangeOfSpec({ ...sniper, pellets: 12 })).toBe('short');
  });
});

describe('rangeOfType', () => {
  it('uses the GameTools type without the Sym.gg data', () => {
    expect(rangeOfType('Shotguns')).toBe('short');
    expect(rangeOfType('SMG-PDWs')).toBe('short');
    expect(rangeOfType('Pistols')).toBe('short');
    expect(rangeOfType('DMRs')).toBe('long');
    expect(rangeOfType('Rifles')).toBe('long');
    expect(rangeOfType('Assault Rifles')).toBe('medium');
    expect(rangeOfType('')).toBe('medium');
  });
});

describe('rangeShares', () => {
  it('counts the kills without aiming at short range', () => {
    expect(rangeShares(3, 7, 'long')).toEqual({
      short: 0.3,
      medium: 0,
      long: 0.7,
    });
  });

  it('adds both to short range for a short range weapon', () => {
    expect(rangeShares(1, 3, 'short')).toEqual({
      short: 1,
      medium: 0,
      long: 0,
    });
  });

  it('puts everything in the range of the weapon without those kills', () => {
    expect(rangeShares(0, 0, 'medium')).toEqual({
      short: 0,
      medium: 1,
      long: 0,
    });
  });
});

describe('rankIndex', () => {
  it('gives 100 to the best (the smaller value) and 0 to the worst', () => {
    const index = rankIndex(
      new Map([
        ['a', 1],
        ['b', 2],
        ['c', 3],
      ]),
    );
    expect(index.get('a')).toBe(100);
    expect(index.get('b')).toBe(50);
    expect(index.get('c')).toBe(0);
  });

  it('turns around when the larger value is the better one', () => {
    const index = rankIndex(
      new Map([
        ['a', 1],
        ['b', 3],
      ]),
      false,
    );
    expect(index.get('a')).toBe(0);
    expect(index.get('b')).toBe(100);
  });

  it('counts the ties half', () => {
    const index = rankIndex(
      new Map([
        ['a', 1],
        ['b', 1],
        ['c', 2],
      ]),
    );
    // one worse and one tie, of 2 others
    expect(index.get('a')).toBe(75);
    expect(index.get('b')).toBe(75);
    expect(index.get('c')).toBe(0);
  });

  it('keeps the unknown values out', () => {
    const index = rankIndex(
      new Map<string, number | null>([
        ['a', 1],
        ['b', null],
        ['c', 2],
      ]),
    );
    expect(index.get('b')).toBeNull();
    expect(index.get('a')).toBe(100);
    expect(index.get('c')).toBe(0);
  });

  it('gives the middle to a single weapon', () => {
    expect(rankIndex(new Map([['a', 1]])).get('a')).toBe(50);
  });
});

describe('handlingValues', () => {
  it('takes the spread after 5 shots and the recoil with its variation', () => {
    expect(
      handlingValues({
        hipSpread: 2,
        hipSpreadPerShot: 0.5,
        adsSpread: 0.05,
        adsSpreadPerShot: 0.25,
        recoil: 0.5,
        recoilVariation: 40,
      }),
    ).toEqual({ hipfire: 4, precision: 1.05, control: 0.7 });
  });

  it('keeps unknown values out and a missing increase as 0', () => {
    expect(
      handlingValues({
        hipSpread: null,
        hipSpreadPerShot: 0.5,
        adsSpread: 0.1,
        adsSpreadPerShot: null,
        recoil: null,
        recoilVariation: 40,
      }),
    ).toEqual({ hipfire: null, precision: 0.1, control: null });
    expect(
      handlingValues({
        hipSpread: 1,
        hipSpreadPerShot: 0,
        adsSpread: 0,
        adsSpreadPerShot: 0,
        recoil: 1,
        recoilVariation: null,
      }).control,
    ).toBe(1);
  });
});
