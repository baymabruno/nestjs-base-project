// How each weapon is used (short, medium or long range) and the indices of
// its handling (docs/CALCULOS.md): the kills without aiming (hip fire) are
// close range; the kills aiming count in the range where the weapon keeps
// its damage (Sym.gg).

import { damageAt } from '../weapons.js';

export const RANGES = ['short', 'medium', 'long'] as const;
export type Range = (typeof RANGES)[number];

/** Distance of each range for the time to kill shown with it */
export const RANGE_METERS: Record<Range, number> = {
  short: 10,
  medium: 35,
  long: 75,
};

/** Effective range below this is short, from it on medium */
export const MEDIUM_FROM_METERS = 15;
/** Effective range from this on is long */
export const LONG_FROM_METERS = 50;
/** The farthest distance measured */
const MAX_METERS = 150;
const HEALTH = 100;

interface Ballistics {
  damages: number[];
  distances: number[];
  pellets: number;
}

/**
 * Shots (bullets in the body) to take down a soldier with full health at a
 * distance; null for shotguns, whose damage depends on the pellets that hit
 */
export function shotsToKill(spec: Ballistics, meters: number): number | null {
  if (spec.pellets > 1) return null;
  const damage = damageAt(spec.damages, spec.distances, meters);
  if (damage <= 0) return null;
  // 33.4 for a third still takes 3 shots
  return Math.ceil(HEALTH / damage - 1e-6);
}

/**
 * Effective range: the farthest distance (up to 150 m) at which the weapon
 * still takes down with as few shots as up close. Shotguns: where the damage
 * of a pellet starts to fall.
 */
export function effectiveRange(spec: Ballistics): number {
  const at = (meters: number) =>
    spec.pellets > 1
      ? damageAt(spec.damages, spec.distances, meters) <
        damageAt(spec.damages, spec.distances, 0)
        ? 1
        : 0
      : (shotsToKill(spec, meters) ?? Infinity);
  const close = at(0);
  let farthest = 0;
  for (let meters = 1; meters <= MAX_METERS; meters++) {
    if (at(meters) > close) break;
    farthest = meters;
  }
  return farthest;
}

/** The range where the weapon is used aiming: by its effective range */
export function rangeOfSpec(spec: Ballistics): Range {
  if (spec.pellets > 1) return 'short';
  const meters = effectiveRange(spec);
  if (meters < MEDIUM_FROM_METERS) return 'short';
  return meters < LONG_FROM_METERS ? 'medium' : 'long';
}

/**
 * Without the Sym.gg data: the range of the GameTools type (shotguns, SMGs
 * and pistols short; DMRs and sniper rifles long; the others medium)
 */
export function rangeOfType(type: string): Range {
  if (['Shotguns', 'SMG-PDWs', 'Pistols'].includes(type)) return 'short';
  if (['DMRs', 'Rifles'].includes(type)) return 'long';
  return 'medium';
}

/**
 * Share of the use of a weapon in each range: the kills without aiming are
 * short range, the kills aiming count in the range of the weapon. Without
 * those kills (no kills, or data from before they were collected), all of
 * it is the range of the weapon.
 */
export function rangeShares(
  hipfireKills: number,
  scopedKills: number,
  weaponRange: Range,
): Record<Range, number> {
  const shares: Record<Range, number> = { short: 0, medium: 0, long: 0 };
  const kills = hipfireKills + scopedKills;
  if (kills <= 0) {
    shares[weaponRange] = 1;
    return shares;
  }
  shares.short += hipfireKills / kills;
  shares[weaponRange] += scopedKills / kills;
  return shares;
}

/**
 * 0 to 100 by the place among the weapons: the share of the others that are
 * worse (ties count half). lowerIsBetter: the smaller value is the better one
 * (spread, recoil). Null values stay null and do not count.
 */
export function rankIndex<K>(
  values: Map<K, number | null>,
  lowerIsBetter = true,
): Map<K, number | null> {
  const known = [...values.values()].filter(
    (value): value is number => value !== null && Number.isFinite(value),
  );
  const result = new Map<K, number | null>();
  for (const [key, value] of values) {
    if (value === null || !Number.isFinite(value)) {
      result.set(key, null);
      continue;
    }
    // a single weapon has no others to compare with: the middle
    if (known.length < 2) {
      result.set(key, 50);
      continue;
    }
    const worse = known.filter((other) =>
      lowerIsBetter ? other > value : other < value,
    ).length;
    const ties = known.filter((other) => other === value).length - 1;
    result.set(
      key,
      Math.round((100 * (worse + ties / 2)) / (known.length - 1)),
    );
  }
  return result;
}

/** Spread and recoil values of the Sym.gg data (degrees) */
export interface Handling {
  hipSpread: number | null;
  hipSpreadPerShot: number | null;
  adsSpread: number | null;
  adsSpreadPerShot: number | null;
  recoil: number | null;
  recoilVariation: number | null;
}

// shots of a burst: the spread after them (the first shot and 4 more)
const BURST_SHOTS = 5;

const after = (first: number | null, perShot: number | null) =>
  first === null ? null : first + (BURST_SHOTS - 1) * (perShot ?? 0);

/**
 * The raw values of the indices (smaller is better):
 * - hipfire: the spread without aiming after a burst of 5 shots
 * - precision: the spread aiming after a burst of 5 shots
 * - control: the recoil of a shot aiming, plus its sideways variation
 */
export function handlingValues(spec: Handling) {
  return {
    hipfire: after(spec.hipSpread, spec.hipSpreadPerShot),
    precision: after(spec.adsSpread, spec.adsSpreadPerShot),
    control:
      spec.recoil === null
        ? null
        : spec.recoil * (1 + (spec.recoilVariation ?? 0) / 100),
  };
}
