import { damageAt, matchName, timeToKill, weaponSlug } from './weapons.js';

// M433: 25 up to 21 m, 20 up to 75 m, then 16.7
const M433 = {
  damages: [25, 25, 20, 20, 16.7],
  distances: [0, 21, 21, 75, 75],
};
// M2010 ESR: 80, rising to 100 from 54 to 75 m, falling to 62.5 at 160 m
const M2010 = {
  damages: [80, 80, 100, 100, 62.5],
  distances: [0, 54, 75, 120, 160],
};

describe('matchName', () => {
  it('keeps only letters and digits, in upper case', () => {
    expect(matchName('SOR-556 MK2')).toBe('SOR556MK2');
    expect(matchName('vz. 61')).toBe(matchName('VZ. 61'));
    expect(matchName('M/60')).toBe('M60');
  });
});

describe('weaponSlug', () => {
  it('turns the name into a URL path', () => {
    expect(weaponSlug('SOR-556 MK2')).toBe('sor-556-mk2');
    expect(weaponSlug('18.5KS-K')).toBe('18-5ks-k');
    expect(weaponSlug('M/60')).toBe('m-60');
    expect(weaponSlug(' M433 ')).toBe('m433');
  });
});

describe('damageAt', () => {
  it('keeps the first value up to the drop', () => {
    expect(damageAt(M433.damages, M433.distances, 0)).toBe(25);
    expect(damageAt(M433.damages, M433.distances, 10)).toBe(25);
  });

  it('drops at the distance shared by two points', () => {
    expect(damageAt(M433.damages, M433.distances, 21)).toBe(20);
    expect(damageAt(M433.damages, M433.distances, 50)).toBe(20);
    expect(damageAt(M433.damages, M433.distances, 75)).toBe(16.7);
  });

  it('keeps the last value beyond the last point', () => {
    expect(damageAt(M433.damages, M433.distances, 300)).toBe(16.7);
    expect(damageAt(M2010.damages, M2010.distances, 200)).toBe(62.5);
  });

  it('is linear between two points at different distances', () => {
    expect(damageAt(M2010.damages, M2010.distances, 64.5)).toBeCloseTo(90);
    expect(damageAt(M2010.damages, M2010.distances, 140)).toBeCloseTo(81.25);
  });

  it('is zero without points', () => {
    expect(damageAt([], [], 10)).toBe(0);
  });
});

describe('timeToKill', () => {
  const spec = { rpm: 600, pellets: 1, ...M433 };

  it('counts the intervals between the bullets', () => {
    // 4 bullets of 25: 3 intervals of 100 ms
    expect(timeToKill(spec, 10)).toBe(300);
    // 5 bullets of 20
    expect(timeToKill(spec, 50)).toBe(400);
    // 6 bullets of 16.7
    expect(timeToKill(spec, 100)).toBe(500);
  });

  it('kills with 3 bullets of 33.4', () => {
    expect(
      timeToKill({ rpm: 600, pellets: 1, damages: [33.4], distances: [0] }, 0),
    ).toBe(200);
  });

  it('is zero for a single bullet kill', () => {
    expect(
      timeToKill({ rpm: 40, pellets: 1, damages: [100], distances: [0] }, 0),
    ).toBe(0);
  });

  it('is null for shotguns, without a fire rate or damage', () => {
    expect(timeToKill({ ...spec, pellets: 16 }, 10)).toBeNull();
    expect(timeToKill({ ...spec, rpm: 0 }, 10)).toBeNull();
    expect(
      timeToKill({ rpm: 600, pellets: 1, damages: [], distances: [] }, 10),
    ).toBeNull();
  });
});
