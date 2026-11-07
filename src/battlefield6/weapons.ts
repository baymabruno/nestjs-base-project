/**
 * Name of a weapon for matching GameTools and Sym.gg: letters and digits
 * only, e.g. "SOR-556 MK2" -> "SOR556MK2"
 */
export const matchName = (name: string) =>
  name.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** URL path of a weapon page: "SOR-556 MK2" -> "sor-556-mk2" */
export const weaponSlug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * Damage of a bullet at a distance (meters), from the Sym.gg points: linear
 * between two points, a drop where two points share the distance, and the
 * last value beyond the last point
 */
export function damageAt(
  damages: number[],
  distances: number[],
  meters: number,
): number {
  if (damages.length === 0) return 0;
  for (let index = distances.length - 1; index >= 0; index--) {
    if (meters < distances[index]) continue;
    const next = index + 1;
    // beyond the last point, or exactly at a drop: the value from here on
    if (next >= distances.length || distances[next] === distances[index]) {
      return damages[index];
    }
    const share =
      (meters - distances[index]) / (distances[next] - distances[index]);
    return damages[index] + (damages[next] - damages[index]) * share;
  }
  return damages[0];
}

const HEALTH = 100;

/**
 * Time to kill a soldier with full health (100) at a distance, with every
 * bullet hitting the body: (bullets - 1) intervals of the fire rate, in
 * milliseconds. Null for shotguns, whose damage depends on how many pellets
 * hit.
 */
export function timeToKill(
  spec: {
    rpm: number;
    pellets: number;
    damages: number[];
    distances: number[];
  },
  meters: number,
): number | null {
  if (spec.pellets > 1 || spec.rpm <= 0) return null;
  const damage = damageAt(spec.damages, spec.distances, meters);
  if (damage <= 0) return null;
  // the damages are rounded in the data (33.4 for a third): a small margin
  // keeps 3 x 33.4 a kill
  const bullets = Math.ceil(HEALTH / damage - 1e-6);
  return Math.round(((bullets - 1) * 60_000) / spec.rpm);
}
