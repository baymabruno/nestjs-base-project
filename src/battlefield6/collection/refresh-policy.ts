import { Bf6Platform, Bf6PriorityTier } from '../../generated/prisma/client.js';
import type { WeaponStat } from '../gametools/gametools.schemas.js';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Without a change for this long, a player goes from weekly to monthly */
export const MONTHLY_AFTER_DAYS = 30;
export const WEEKLY_DAYS = 7;
export const MONTHLY_DAYS = 30;
/** Players not found this many times in a row are never checked again */
export const GONE_AFTER_FAILURES = 5;
// the checks of a tier spread over ±10% of the interval, so the players
// found together do not come due all at the same time
const JITTER = 0.1;

/** Platform of a GameTools value: pc, steam, ea, psn, ps5, xboxseries... */
export function platformOf(value: string | null | undefined): Bf6Platform {
  const name = (value ?? '').toLowerCase();
  if (name.startsWith('ps')) return Bf6Platform.PSN;
  if (name.startsWith('xbox')) return Bf6Platform.XBOX;
  return Bf6Platform.PC;
}

/** Totals of a weapon in weapon_totals (bf6_players) */
export type WeaponTotals = [
  kills: number,
  headshotKills: number,
  shotsFired: number,
  shotsHit: number,
  seconds: number,
  damage: number,
  hipfireKills: number,
  scopedKills: number,
  multiKills: number,
  spawns: number,
];

// totals stored before the newer values have fewer (6 or 8 values)
const TOTALS_LENGTH = 10;

export interface WeaponChange {
  weapon: WeaponStat;
  totals: WeaponTotals;
  delta: WeaponTotals;
}

const totalsOf = (weapon: WeaponStat): WeaponTotals => [
  Math.round(weapon.kills),
  Math.round(weapon.headshotKills),
  Math.round(weapon.shotsFired),
  Math.round(weapon.shotsHit),
  Math.round(weapon.timeEquipped),
  Math.round(weapon.damage),
  Math.round(weapon.hipfireKills),
  Math.round(weapon.scopedKills),
  Math.round(weapon.multiKills),
  Math.round(weapon.spawns),
];

/**
 * The totals of each weapon now and the changes since the previous check.
 * The first check (no previous totals) is only the baseline: no changes. A
 * weapon missing before had 0. A total that went down (a reset of the
 * profile) is not a change: the new totals become the base. Totals stored
 * before a value existed (shorter) count no change of that value.
 */
export function weaponChanges(
  previous: Record<string, WeaponTotals> | null,
  weapons: WeaponStat[],
): { totals: Record<string, WeaponTotals>; changes: WeaponChange[] } {
  const totals: Record<string, WeaponTotals> = {};
  const changes: WeaponChange[] = [];
  for (const weapon of weapons) {
    const now = totalsOf(weapon);
    totals[weapon.id] = now;
    if (!previous) continue;
    const stored = previous[weapon.id];
    const before = stored ?? new Array<number>(TOTALS_LENGTH).fill(0);
    const delta = now.map(
      // a value the stored totals did not have yet: no change
      (value, index) => value - (before[index] ?? value),
    ) as WeaponTotals;
    if (delta.some((value) => value < 0)) continue;
    if (delta.every((value) => value === 0)) continue;
    changes.push({ weapon, totals: now, delta });
  }
  return { totals, changes };
}

export interface Schedule {
  tier: Bf6PriorityTier;
  nextCheckAt: Date;
  lastActiveAt: Date | null;
}

const after = (now: Date, ms: number, random: () => number) =>
  new Date(now.getTime() + ms * (1 + JITTER * (2 * random() - 1)));

/**
 * The tier of a player after a check, and when to check again:
 * - the first check is a baseline: again in a day, to see if the player plays
 * - kills changed (active): daily
 * - no change for less than 30 days: weekly
 * - no change for 30 days or more (or never seen active): monthly
 */
export function scheduleAfterCheck(
  {
    firstCheck,
    changed,
    lastActiveAt,
    createdAt,
  }: {
    firstCheck: boolean;
    changed: boolean;
    lastActiveAt: Date | null;
    createdAt: Date;
  },
  now: Date,
  dailyMs: number,
  random = Math.random,
): Schedule {
  if (firstCheck) {
    return {
      tier: Bf6PriorityTier.DAILY,
      nextCheckAt: after(now, dailyMs, random),
      lastActiveAt,
    };
  }
  if (changed) {
    return {
      tier: Bf6PriorityTier.DAILY,
      nextCheckAt: after(now, dailyMs, random),
      lastActiveAt: now,
    };
  }
  const idleSince = lastActiveAt ?? createdAt;
  const idleDays = (now.getTime() - idleSince.getTime()) / DAY_MS;
  // never seen active a week after it entered: as an old inactive one
  const monthly =
    idleDays >= MONTHLY_AFTER_DAYS ||
    (!lastActiveAt && idleDays >= WEEKLY_DAYS);
  return monthly
    ? {
        tier: Bf6PriorityTier.MONTHLY,
        nextCheckAt: after(now, MONTHLY_DAYS * DAY_MS, random),
        lastActiveAt,
      }
    : {
        tier: Bf6PriorityTier.WEEKLY,
        nextCheckAt: after(now, WEEKLY_DAYS * DAY_MS, random),
        lastActiveAt,
      };
}

/**
 * A player not found: again in 1, 2, 4... days (a month at most); after
 * GONE_AFTER_FAILURES in a row, never again
 */
export function scheduleAfterNotFound(failures: number, now: Date) {
  const total = failures + 1;
  if (total >= GONE_AFTER_FAILURES) {
    return { tier: Bf6PriorityTier.GONE, nextCheckAt: now, failures: total };
  }
  const days = Math.min(2 ** (total - 1), MONTHLY_DAYS);
  return {
    tier: undefined,
    nextCheckAt: new Date(now.getTime() + days * DAY_MS),
    failures: total,
  };
}
