import { z } from 'zod';
import { PLATFORMS } from '../gametools/gametools.client.js';

// Request and response schemas of /api/v1/battlefield-6: they validate the
// requests and generate the Swagger documentation

const rate = z.number().describe('From 0 to 1');
const nullableRate = rate.nullable().describe('From 0 to 1; null: no shots');

/**
 * The windows of the meta, as in the URL: the totals of the sample (the
 * current base) and the changes of the last 24 hours or 7 days
 */
export const WINDOWS = ['total', '24h', '7d'] as const;
export type MetaWindow = (typeof WINDOWS)[number];

export const windowQuerySchema = z
  .strictObject({
    window: z
      .enum(WINDOWS)
      .default('total')
      .describe(
        'total: the totals of every player of the sample (since the start of their accounts); 24h or 7d: the changes of the last 24 hours or 7 days',
      ),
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

const range = z
  .enum(['short', 'medium', 'long'])
  .describe('short (under 15 m), medium (15 to 49 m) or long (50 m on)');

const rangeStat = z.object({
  share: rate.describe(
    'Share of the use of the weapon in this range: the kills without aiming are short range, those aiming count in the range of the weapon',
  ),
  usageRate: rate.describe(
    'Share of the weapon in the time of all the weapons in this range',
  ),
  score: z
    .number()
    .nullable()
    .describe(
      '0 to 99 among the ranked weapons with at least 20% of their use in this range; null: not ranked here',
    ),
  tier: tier.nullable(),
  ttk: z
    .number()
    .nullable()
    .describe('Time to kill at the distance of the range: 10, 35 or 75 m'),
});

const weaponRanges = {
  rangeClass: range.describe(
    'The range of the weapon aiming: by its effective range (Sym.gg)',
  ),
  ranges: z.object({ short: rangeStat, medium: rangeStat, long: rangeStat }),
};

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
    hipfireRate: rate
      .nullable()
      .describe('Kills without aiming ÷ kills; null: no kills in the window'),
    killsPerLife: z
      .number()
      .nullable()
      .describe('Kills ÷ lives (spawns) with the weapon; null: unknown'),
    multiKillRate: rate
      .nullable()
      .describe('Multikills (2 or more kills in a row) ÷ kills'),
    indices: z
      .object({
        hipfire: z.number().nullable(),
        precision: z.number().nullable(),
        control: z.number().nullable(),
      })
      .describe(
        'Handling, 0 to 100 among all the weapons (Sym.gg): spread without aiming and aiming, and recoil (control)',
      ),
    ...weaponRanges,
  })
  .meta({ id: 'Battlefield6Weapon' });

const windowInfo = {
  window: z.enum(WINDOWS),
  windowStart: z.iso
    .datetime()
    .nullable()
    .describe(
      'Start of the window: never before the start of the season (null for the totals)',
    ),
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
      .describe('When the meta was calculated (null: no change in the window)'),
    lastCollectionAt: z.iso
      .datetime()
      .nullable()
      .describe('When the last collection finished (null: none yet)'),
    sample: z
      .object({
        players: z.number().describe('Players in the sample (not gone)'),
        checked: z
          .number()
          .describe(
            'Players checked at least once: the changes come from the next check',
          ),
      })
      .describe('The sample of players, with or without changes yet'),
    players: z.number().describe('Players active in the window'),
    minPlayers: z.number().describe('Players a weapon needs to be ranked'),
    minMinutes: z.number().describe('Minutes a weapon needs to be ranked'),
    weapons: z
      .array(weaponSchema)
      .describe('The ranked ones by score, then the others by minutes'),
  })
  .meta({ id: 'Battlefield6Weapons' });

const levels = z
  .object({
    recoil: z.number().optional(),
    ads: z.number().optional(),
    hipfire: z.number().optional(),
    range: z.number().optional(),
    magazine: z.number().optional(),
    mobility: z.number().optional(),
  })
  .describe('Levels gained (positive is better)');

export const loadoutSchema = z
  .object({
    kind: z.string().describe('principal or alternativa'),
    title: z.string(),
    focus: z.string().describe('e.g. "Meta geral · curto alcance"'),
    totalPoints: z.number().describe('At most 100 (Pick 100)'),
    magSize: z.number().nullable(),
    impact: levels,
    attachments: z.array(
      z.object({
        slot: z.string(),
        name: z.string().describe('Name in Portuguese'),
        original: z.string().optional().describe('Name in the game'),
        points: z.number(),
        impact: levels,
        why: z.string().describe('Reason of the choice, in Portuguese'),
      }),
    ),
  })
  .meta({ id: 'Battlefield6Loadout' });

export const attachmentSchema = z
  .object({
    slot: z.string().describe('Slot in Portuguese, as in the loadouts'),
    id: z.string(),
    name: z.string().describe('Name in Portuguese'),
    original: z.string().describe('Name in the game'),
    points: z.number(),
    impact: levels,
    magSize: z
      .number()
      .nullable()
      .describe('Rounds of a magazine; null: not a magazine'),
    default: z
      .boolean()
      .describe('The choice of a required slot on a bare weapon'),
    mount: z
      .string()
      .nullable()
      .describe('A mount shared by several slots: one of them at most'),
    note: z
      .string()
      .nullable()
      .describe('What the game says about being seen, in Portuguese'),
  })
  .meta({ id: 'Battlefield6Attachment' });

export const weaponDetailsSchema = z
  .object({
    ...windowInfo,
    weapon: weaponSchema
      .nullable()
      .describe('Null: nobody used it in the window'),
    name: z.string(),
    type: z.string(),
    image: z.string().nullable(),
    range: z.object({
      effective: z
        .number()
        .nullable()
        .describe(
          'Farthest distance (m) with as few shots to kill as up close; null: unknown',
        ),
      class: range,
    }),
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
          .array(
            z.object({
              meters: z.number(),
              ms: z.number().nullable(),
              shots: z
                .number()
                .nullable()
                .describe('Shots to kill (STK); null: shotguns'),
            }),
          )
          .describe(
            'Time and shots to kill by distance, every bullet in the body',
          ),
        indices: z
          .object({
            hipfire: z.number().nullable(),
            precision: z.number().nullable(),
            control: z.number().nullable(),
          })
          .describe(
            '0 to 100 by the place among all the weapons: spread without aiming and aiming after 5 shots, and recoil',
          ),
      })
      .nullable()
      .describe('Sym.gg attributes; null: unknown weapon'),
    loadouts: z
      .array(loadoutSchema)
      .describe('Recommended builds (at most 2); empty: none yet'),
    attachments: z
      .array(attachmentSchema)
      .describe(
        'Every attachment the weapon accepts, by slot; empty: unknown weapon',
      ),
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
export type Battlefield6Loadout = z.infer<typeof loadoutSchema>;
export type Battlefield6Attachment = z.infer<typeof attachmentSchema>;
export type Battlefield6Player = z.infer<typeof playerSchema>;
export type Battlefield6PlayerDetails = z.infer<typeof playerDetailsSchema>;
export type PlayerWeapon = z.infer<typeof playerWeapon>;
export type WeaponRanges = {
  rangeClass: z.infer<typeof range>;
  ranges: z.infer<typeof weaponRanges.ranges>;
};
