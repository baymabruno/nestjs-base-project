import { m433, elr40 } from '../../../test/support/battlefield6-fakes.js';
import {
  GONE_AFTER_FAILURES,
  platformOf,
  scheduleAfterCheck,
  scheduleAfterNotFound,
  weaponChanges,
  type WeaponTotals,
} from './refresh-policy.js';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const now = new Date('2026-11-07T12:00:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS);
const inDays = (date: Date) => (date.getTime() - now.getTime()) / DAY_MS;
// the middle of the jitter: exactly the interval
const noJitter = () => 0.5;

describe('platformOf', () => {
  it('maps the GameTools platforms', () => {
    expect(platformOf('pc')).toBe('PC');
    expect(platformOf('steam')).toBe('PC');
    expect(platformOf('ea')).toBe('PC');
    expect(platformOf('psn')).toBe('PSN');
    expect(platformOf('ps5')).toBe('PSN');
    expect(platformOf('xboxseries')).toBe('XBOX');
    expect(platformOf('xboxone')).toBe('XBOX');
    expect(platformOf(null)).toBe('PC');
    expect(platformOf(undefined)).toBe('PC');
  });
});

describe('weaponChanges', () => {
  const weapons = [
    m433({
      kills: 10,
      headshotKills: 2,
      shotsFired: 100,
      shotsHit: 30,
      timeEquipped: 600,
      damage: 1500,
      hipfireKills: 3,
      scopedKills: 7,
      multiKills: 2,
      spawns: 12,
    }),
    elr40({ kills: 1, timeEquipped: 60, scopedKills: 1, spawns: 2 }),
  ];

  it('takes only the baseline on the first check', () => {
    const { totals, changes } = weaponChanges(null, weapons);

    expect(changes).toEqual([]);
    expect(totals).toEqual({
      wp_ar_m433: [10, 2, 100, 30, 600, 1500, 3, 7, 2, 12],
      wp_snp_cdx40: [1, 0, 0, 0, 60, 0, 0, 1, 0, 2],
    });
  });

  it('gives the change of each weapon since the previous check', () => {
    const previous: Record<string, WeaponTotals> = {
      wp_ar_m433: [4, 1, 40, 10, 300, 500, 1, 3, 1, 5],
      wp_snp_cdx40: [1, 0, 0, 0, 60, 0, 0, 1, 0, 2],
    };

    const { changes } = weaponChanges(previous, weapons);

    // the ELR-40 did not change: left out
    expect(changes).toHaveLength(1);
    expect(changes[0].weapon.id).toBe('wp_ar_m433');
    expect(changes[0].totals).toEqual([10, 2, 100, 30, 600, 1500, 3, 7, 2, 12]);
    // kills without aiming and aiming, multikills and lives change too
    expect(changes[0].delta).toEqual([6, 1, 60, 20, 300, 1000, 2, 4, 1, 7]);
  });

  it('counts a weapon new in the profile from 0', () => {
    const { changes } = weaponChanges(
      { wp_ar_m433: [10, 2, 100, 30, 600, 1500, 3, 7, 2, 12] },
      weapons,
    );

    expect(changes.map((change) => change.weapon.id)).toEqual(['wp_snp_cdx40']);
    expect(changes[0].delta).toEqual([1, 0, 0, 0, 60, 0, 0, 1, 0, 2]);
  });

  it('skips a total that went down (a reset), keeping it as the base', () => {
    const { totals, changes } = weaponChanges(
      { wp_ar_m433: [20, 2, 100, 30, 600, 1500, 3, 7, 2, 12] },
      [weapons[0]],
    );

    expect(changes).toEqual([]);
    expect(totals.wp_ar_m433[0]).toBe(10);
  });

  it('counts no change of the values the stored totals did not have yet', () => {
    // totals stored before the kills without aiming and aiming: 6 values
    const stored = [4, 1, 40, 10, 300, 500] as unknown as WeaponTotals;

    const { changes } = weaponChanges({ wp_ar_m433: stored }, [weapons[0]]);

    // no lifetime spike: the new values start at 0 change
    expect(changes[0].delta).toEqual([6, 1, 60, 20, 300, 1000, 0, 0, 0, 0]);
    expect(changes[0].totals).toEqual([10, 2, 100, 30, 600, 1500, 3, 7, 2, 12]);
  });

  it('counts no change of the multikills and lives missing in 8-value totals', () => {
    // totals stored before the multikills and the lives: 8 values
    const stored = [4, 1, 40, 10, 300, 500, 1, 3] as unknown as WeaponTotals;

    const { changes } = weaponChanges({ wp_ar_m433: stored }, [weapons[0]]);

    expect(changes[0].delta).toEqual([6, 1, 60, 20, 300, 1000, 2, 4, 0, 0]);
  });

  it('keeps as a change a weapon that only gained lives', () => {
    const { changes } = weaponChanges(
      { wp_ar_m433: [10, 2, 100, 30, 600, 1500, 3, 7, 2, 10] },
      [weapons[0]],
    );

    expect(changes[0].delta).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 2]);
  });

  it('rounds the totals', () => {
    const { totals } = weaponChanges(null, [m433({ timeEquipped: 59.6 })]);
    expect(totals.wp_ar_m433[4]).toBe(60);
  });
});

describe('scheduleAfterCheck', () => {
  const schedule = (
    state: Partial<Parameters<typeof scheduleAfterCheck>[0]>,
    random = noJitter,
  ) =>
    scheduleAfterCheck(
      {
        firstCheck: false,
        changed: false,
        lastActiveAt: null,
        createdAt: daysAgo(1),
        ...state,
      },
      now,
      DAY_MS,
      random,
    );

  it('checks a new player again in a day, to see if it plays', () => {
    const next = schedule({ firstCheck: true });

    expect(next.tier).toBe('DAILY');
    expect(inDays(next.nextCheckAt)).toBeCloseTo(1);
    expect(next.lastActiveAt).toBeNull();
  });

  it('keeps an active player daily, marking the activity now', () => {
    const next = schedule({ changed: true, lastActiveAt: daysAgo(10) });

    expect(next.tier).toBe('DAILY');
    expect(inDays(next.nextCheckAt)).toBeCloseTo(1);
    expect(next.lastActiveAt).toEqual(now);
  });

  it('checks weekly a player idle for less than 30 days', () => {
    const next = schedule({ lastActiveAt: daysAgo(29) });

    expect(next.tier).toBe('WEEKLY');
    expect(inDays(next.nextCheckAt)).toBeCloseTo(7);
    expect(next.lastActiveAt).toEqual(daysAgo(29));
  });

  it('checks monthly a player idle for 30 days or more', () => {
    const next = schedule({ lastActiveAt: daysAgo(30) });

    expect(next.tier).toBe('MONTHLY');
    expect(inDays(next.nextCheckAt)).toBeCloseTo(30);
  });

  it('checks monthly a player never active a week after it entered', () => {
    expect(schedule({ createdAt: daysAgo(3) }).tier).toBe('WEEKLY');
    expect(schedule({ createdAt: daysAgo(7) }).tier).toBe('MONTHLY');
  });

  it('spreads the checks over ±10% of the interval', () => {
    const low = schedule({ changed: true }, () => 0);
    const high = schedule({ changed: true }, () => 1);

    expect(inDays(low.nextCheckAt)).toBeCloseTo(0.9);
    expect(inDays(high.nextCheckAt)).toBeCloseTo(1.1);
  });
});

describe('scheduleAfterNotFound', () => {
  it('waits 1, 2, 4 and 8 days, then gives up', () => {
    const waits = [0, 1, 2, 3].map((failures) => {
      const next = scheduleAfterNotFound(failures, now);
      expect(next.tier).toBeUndefined();
      expect(next.failures).toBe(failures + 1);
      return inDays(next.nextCheckAt);
    });
    expect(waits).toEqual([1, 2, 4, 8]);

    const gone = scheduleAfterNotFound(GONE_AFTER_FAILURES - 1, now);
    expect(gone.tier).toBe('GONE');
    expect(gone.failures).toBe(GONE_AFTER_FAILURES);
  });
});
