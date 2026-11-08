import { z } from 'zod';

// Only the fields the application uses are kept (z.object strips the rest).
// API reference: https://api.gametools.network/docs

// ids come as strings in the profiles and as numbers in the other lists
const id = z.coerce.bigint();
const count = z.number().nonnegative().catch(0);

/** A weapon in a profile: totals of the player with it, since the start */
export const weaponStatSchema = z.object({
  // e.g. wp_ar_m433
  id: z.string().min(1),
  name: z.string(),
  // e.g. "Assault Rifles"
  type: z.string(),
  image: z.string().nullish(),
  kills: count,
  damage: count,
  headshotKills: count,
  shotsFired: count,
  shotsHit: count,
  // seconds with the weapon equipped
  timeEquipped: count,
  // kills without aiming (hip fire) and aiming down the sights: together,
  // the kills of the weapon
  hipfireKills: count,
  scopedKills: count,
  // kills of 2 or more in a row, and the lives (spawns) with the weapon
  multiKills: count,
  spawns: count,
});
export type WeaponStat = z.infer<typeof weaponStatSchema>;

/**
 * GET /bf6/stats/: the profile of a player, with the totals since the start
 * (the changes between two checks give the recent activity)
 */
export const playerProfileSchema = z.object({
  // EA persona id
  id,
  // EA account id
  userId: id.nullish(),
  // only when the player was requested by the name
  userName: z.string().nullish(),
  // kills of the whole profile: a change means the player played
  kills: count,
  weapons: z.array(weaponStatSchema).catch([]),
});
export type PlayerProfile = z.infer<typeof playerProfileSchema>;

/**
 * GET /bf2042/player/?name=: the EA name directory (the accounts are the
 * same in Battlefield 6), the names that start with the term. The BF6 route
 * of the same search answers nothing.
 */
export const nameSearchSchema = z.object({
  results: z
    .array(
      z.object({
        personaId: id,
        nucleusId: id.nullish(),
        name: z.string(),
        // pc, psn, xboxone, xboxseries...
        platform: z.string().nullish(),
      }),
    )
    .catch([]),
});
export type NameSearch = z.infer<typeof nameSearchSchema>;

const timestamp = z.object({ seconds: z.coerce.number() });

/** GET /bf6/pastseasons/: the seasons that ended */
export const pastSeasonsSchema = z.object({
  seasons: z.array(
    z.object({
      // "Season4"; the ranked ones are "CompetitiveSeason4"
      name: z.string(),
      validUntil: z.object({ start: timestamp, end: timestamp }),
    }),
  ),
});
export type PastSeasons = z.infer<typeof pastSeasonsSchema>;

/** GET /bf6/servers/: the Portal servers online, with their owners */
export const serversSchema = z.object({
  servers: z.array(
    z.object({
      owner: z
        .object({
          personaId: id,
          nucleusId: id.nullish(),
          // steam, ps5, xboxseries...
          platform: z.string().nullish(),
        })
        .nullish()
        .catch(null),
    }),
  ),
});
export type Servers = z.infer<typeof serversSchema>;
