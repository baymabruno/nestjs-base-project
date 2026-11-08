import { z } from 'zod';
import { PLATFORMS } from '../gametools/gametools.client.js';

const count = z.number().nullable().describe('Null when the step failed');

const tiers = z
  .object({
    NEW: z.number(),
    DAILY: z.number(),
    WEEKLY: z.number(),
    MONTHLY: z.number(),
    GONE: z.number(),
  })
  .describe('Players of the sample in each tier (the refresh queue)');

export const battlefield6RunSchema = z
  .object({
    ok: z.boolean().describe('False when a step failed (see errors)'),
    startedAt: z.iso.datetime(),
    durationMs: z.number(),
    specs: count.describe('Weapons in the Sym.gg data'),
    season: z
      .string()
      .nullable()
      .describe('Current season, e.g. Season5 (null: the step failed)'),
    serverOwners: count.describe(
      'Owners of Portal servers new in the sample (null also when BF6_DISCOVER_SERVER_OWNERS is false)',
    ),
    seedNames: z
      .object({
        lookups: z.number(),
        players: z.number().describe('New in the sample'),
        notFound: z.array(z.string()),
      })
      .nullable()
      .describe('Names of the seed list looked up'),
    prefixScan: z
      .object({
        searches: z.number(),
        players: z.number().describe('New in the sample'),
        throttled: z
          .boolean()
          .describe('EA refused a search: it waits BF6_SEARCH_COOLDOWN_MS'),
      })
      .nullable()
      .describe('Prefix scan of the EA directory (null: off or failed)'),
    refresh: z
      .object({
        checked: z.number().describe('Profiles checked'),
        active: z.number().describe('Checks whose kills had changed'),
        failed: z.number().describe('Players not found or requests failed'),
      })
      .nullable()
      .describe('The refresh queue (null: the step failed)'),
    meta: z
      .object({ TOTAL: z.number(), DAY: z.number(), WEEK: z.number() })
      .nullable()
      .describe(
        'Weapons in the meta of each window: the totals of the sample, the last 24 hours and 7 days',
      ),
    deleted: count.describe('Changes older than the windows deleted'),
    queues: z
      .object({
        players: tiers,
        discovery: z
          .object({ PREFIX: z.number(), NAME: z.number() })
          .describe('Pending tasks of the discovery queue'),
      })
      .nullable(),
    errors: z
      .record(z.string(), z.string())
      .describe('Message of each failed step'),
  })
  .meta({ id: 'Battlefield6Run' });

export const battlefield6StatusSchema = z
  .object({
    running: z.boolean().describe('A run holds the lock now'),
    lastRun: battlefield6RunSchema
      .nullable()
      .describe('Summary of the last run that finished (null: none yet)'),
  })
  .meta({ id: 'Battlefield6Status' });

const numericId = z
  .string()
  .regex(/^\d{1,19}$/, 'must be a number')
  .transform((value) => BigInt(value));

export const playersImportSchema = z
  .strictObject({
    ids: z
      .array(
        z.strictObject({
          id: numericId.describe('EA persona id (GameTools playerid)'),
          nucleusId: numericId
            .optional()
            .describe('EA account id (GameTools nucleus_id)'),
        }),
      )
      .max(10_000)
      .default([])
      .describe('Players by the ids: to the head of the refresh queue'),
    names: z
      .array(z.string().trim().min(1).max(64))
      .max(10_000)
      .default([])
      .describe(
        'Exact names on the platform (the EA name on PC), looked up by the next runs (BF6_SEED_NAMES_PER_RUN each)',
      ),
    platform: z
      .enum(PLATFORMS)
      .default('pc')
      .describe('Platform of the ids and the names'),
    prefixes: z
      .array(z.string().trim().min(4).max(12))
      .max(10_000)
      .default([])
      .describe('Terms for the prefix scan of the EA name directory'),
  })
  .meta({ id: 'Battlefield6PlayersImport' });

export const playersImportResultSchema = z
  .object({
    players: z.number().describe('Players new in the refresh queue'),
    names: z.number().describe('Names new in the discovery queue'),
    prefixes: z.number().describe('Prefixes new in the discovery queue'),
  })
  .meta({ id: 'Battlefield6PlayersImportResult' });

export type Battlefield6Run = z.infer<typeof battlefield6RunSchema>;
export type Battlefield6Status = z.infer<typeof battlefield6StatusSchema>;
export type PlayersImport = z.infer<typeof playersImportSchema>;
export type PlayersImportResult = z.infer<typeof playersImportResultSchema>;
