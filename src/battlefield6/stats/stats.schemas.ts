import { z } from 'zod';
import { PLATFORMS } from '../gametools/gametools.client.js';

// Request and response schemas of /api/v1/battlefield-6: they validate the
// requests and generate the Swagger documentation

const rate = z.number().describe('From 0 to 1');
const nullableRate = rate.nullable().describe('From 0 to 1; null: no shots');

/** The windows of the meta, as in the URL */
export const WINDOWS = ['24h', '7d'] as const;
export type MetaWindow = (typeof WINDOWS)[number];

export const windowQuerySchema = z
  .strictObject({
    window: z
      .enum(WINDOWS)
      .default('7d')
      .describe('The changes of the last 24 hours or 7 days'),
  })
  .meta({ id: 'Battlefield6WindowQuery' });

export const weaponIdSchema = z.strictObject({
  weaponId: z
    .string()
    .regex(/^[a-z0-9_-]{1,64}$/)
    .describe('GameTools id (wp_ar_m433) or the name in the URL (m433)'),
});

export const playerIdSchema = z.strictObject({
  playerId: z
    .string()
    .regex(/^\d{1,19}$/)
    .transform((value) => BigInt(value)),
});

export const playerSearchQuerySchema = z
  .strictObject({
    name: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .describe('Exact name on the platform (the EA name on PC)'),
    platform: z.enum(PLATFORMS).default('pc'),
  })
  .meta({ id: 'Battlefield6PlayerSearchQuery' });

const seasonSchema = z
  .object({
    name: z.string().describe('e.g. Season5'),
    number: z.number(),
    startedAt: z.iso.datetime(),
  })
  .meta({ id: 'Battlefield6Season' });

const tier = z.enum(['S', 'A', 'B', 'C', 'D']);

export const weaponSchema = z
  .object({
    id: z.string().describe('GameTools id, e.g. wp_ar_m433'),
    slug: z.string().describe('Name in the URL, e.g. m433'),
    name: z.string(),
    type: z.string().describe('GameTools type, e.g. Assault Rifles'),
    image: z.string().nullable(),
    players: z
      .number()
      .describe('Players that used the weapon 3 minutes or more in the window'),
    pickRate: rate.describe('Those players ÷ players active in the window'),
    minutes: z.number().describe('Minutes equipped in the window, summed'),
    usageRate: rate.describe('Share of the time equipped of all the weapons'),
    kills: z.number(),
    kpm: z.number().describe('Kills per minute equipped'),
    adjustedKpm: z
      .number()
      .describe('Kills per minute pulled toward the average (small samples)'),
    dpm: z.number().describe('Damage per minute equipped'),
    accuracy: nullableRate.describe('Shots hit ÷ shots fired'),
    headshotRate: rate.nullable().describe('Kills with headshots ÷ kills'),
    significant: z
      .boolean()
      .describe('Enough players and minutes in the window to be ranked'),
    score: z
      .number()
      .nullable()
      .describe('0 to 99 among the ranked weapons; null: not ranked'),
    tier: tier.nullable(),
    rpm: z.number().nullable().describe('Fire rate (Sym.gg); null: unknown'),
    magSize: z.number().nullable(),
    ttk: z
      .number()
      .nullable()
      .describe(
        'Time to kill at 10 meters with every bullet in the body (ms); null: shotguns or unknown',
      ),
  })
  .meta({ id: 'Battlefield6Weapon' });

const windowInfo = {
  window: z.enum(WINDOWS),
  windowStart: z.iso
    .datetime()
    .nullable()
    .describe('Start of the window: never before the start of the season'),
  windowEnd: z.iso.datetime().nullable(),
  season: seasonSchema.nullable().describe('Null before the first collection'),
  specsVersion: z
    .string()
    .nullable()
    .describe('Version of the Sym.gg data, e.g. "2.1.1.0 (13 OCT 2026)"'),
};

export const weaponsSchema = z
  .object({
    ...windowInfo,
    updatedAt: z.iso
      .datetime()
      .nullable()
      .describe('When the meta was calculated'),
    players: z.number().describe('Players active in the window'),
    minPlayers: z.number().describe('Players a weapon needs to be ranked'),
    minMinutes: z.number().describe('Minutes a weapon needs to be ranked'),
    weapons: z
      .array(weaponSchema)
      .describe('The ranked ones by score, then the others by minutes'),
  })
  .meta({ id: 'Battlefield6Weapons' });

export const weaponDetailsSchema = z
  .object({
    ...windowInfo,
    weapon: weaponSchema
      .nullable()
      .describe('Null: nobody used it in the window'),
    name: z.string(),
    type: z.string(),
    image: z.string().nullable(),
    specs: z
      .object({
        class: z.string().describe('Sym.gg class, e.g. assaultrifle'),
        rpm: z.number(),
        magSize: z.number(),
        pellets: z.number(),
        velocity: z.number().describe('Bullet speed (m/s)'),
        reloadSeconds: z.number().nullable(),
        reloadEmptySeconds: z.number().nullable(),
        deploySeconds: z.number().nullable(),
        ammo: z.string().nullable(),
        damage: z
          .array(z.object({ meters: z.number(), damage: z.number() }))
          .describe('Damage of a bullet (a pellet) by distance'),
        ttk: z
          .array(z.object({ meters: z.number(), ms: z.number().nullable() }))
          .describe('Time to kill by distance (ms), every bullet in the body'),
      })
      .nullable()
      .describe('Sym.gg attributes; null: unknown weapon'),
  })
  .meta({ id: 'Battlefield6WeaponDetails' });

export const playerSchema = z
  .object({
    id: z.string().describe('EA persona id'),
    name: z.string().nullable(),
    platform: z.enum(['PC', 'PSN', 'XBOX']),
    tier: z
      .enum(['NEW', 'DAILY', 'WEEKLY', 'MONTHLY', 'GONE'])
      .describe('How often the player is checked'),
    lastCheckedAt: z.iso
      .datetime()
      .nullable()
      .describe('Last check; null: not yet'),
    lastActiveAt: z.iso
      .datetime()
      .nullable()
      .describe('Last check whose kills had changed'),
  })
  .meta({ id: 'Battlefield6Player' });

const playerWeapon = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  type: z.string(),
  image: z.string().nullable(),
  minutes: z.number(),
  kills: z.number(),
  kpm: z.number(),
  accuracy: nullableRate,
  headshotRate: rate.nullable(),
});

export const playerDetailsSchema = z
  .object({
    player: playerSchema,
    recent: z
      .array(playerWeapon)
      .describe('The changes of the last 7 days, most used first'),
    total: z
      .array(playerWeapon)
      .describe('The totals of the profile, most used first'),
  })
  .meta({ id: 'Battlefield6PlayerDetails' });

export type WindowQuery = z.infer<typeof windowQuerySchema>;
export type WeaponId = z.infer<typeof weaponIdSchema>;
export type PlayerId = z.infer<typeof playerIdSchema>;
export type PlayerSearchQuery = z.infer<typeof playerSearchQuerySchema>;
export type Battlefield6Weapon = z.infer<typeof weaponSchema>;
export type Battlefield6Weapons = z.infer<typeof weaponsSchema>;
export type Battlefield6WeaponDetails = z.infer<typeof weaponDetailsSchema>;
export type Battlefield6Player = z.infer<typeof playerSchema>;
export type Battlefield6PlayerDetails = z.infer<typeof playerDetailsSchema>;
export type PlayerWeapon = z.infer<typeof playerWeapon>;
