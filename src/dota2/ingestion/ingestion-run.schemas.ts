import { z } from 'zod';
import {
  ingestionRunQuerySchema,
  type IngestionRunQuery,
} from '../../ingestion/ingestion.schemas.js';

import { POSITION_DAYS } from '../dota2.env.js';

const HOURS_PER_DAY = 24;

/**
 * Days of a period in hours or days: "36h" -> 2 (hours rounded up), "3d" ->
 * 3; null when invalid or out of 1 to 14 days. The same rule as period_days
 * of setup.sh, which checks it before the import starts.
 */
export const periodDays = (period: string): number | null => {
  const match = /^(\d+)([hd])$/.exec(period);
  if (!match) return null;
  const value = Number(match[1]);
  const days = match[2] === 'h' ? Math.ceil(value / HOURS_PER_DAY) : value;
  return days >= 1 && days <= POSITION_DAYS ? days : null;
};

/** The collection route of Dota 2: the minutes, and the period of STRATZ */
export const dota2RunQuerySchema = ingestionRunQuerySchema
  .extend({
    period: z
      .string()
      .optional()
      .transform((value, ctx) => {
        if (value === undefined) return undefined;
        const days = periodDays(value);
        if (days === null) {
          ctx.addIssue({
            code: 'custom',
            message:
              'must be hours or days from 1h to 14d (336h), e.g. 36h or 3d',
          });
          return z.NEVER;
        }
        return days;
      })
      .describe(
        'Days of the STRATZ data by role fetched again, in hours (rounded up to days) or days, from 1h to 14d (default: STRATZ_DAYS, 14); the days older than 14 are always deleted',
      ),
  })
  .meta({ id: 'Dota2IngestionRunQuery' });

/** The query of the route, with the period in days (absent: STRATZ_DAYS) */
export type Dota2RunQuery = IngestionRunQuery & { period?: number };

const count = z.number().nullable().describe('Null when the step failed');

export const ingestionRunSchema = z
  .object({
    ok: z.boolean().describe('False when a step failed (see errors)'),
    startedAt: z.iso.datetime(),
    durationMs: z.number(),
    gameData: z.boolean().describe('Heroes, items and patches synced'),
    deleted: count.describe('Expired matches deleted'),
    proMatches: count.describe('New pro matches'),
    publicMatches: count.describe('New public matches'),
    stratzDays: z
      .number()
      .nullable()
      .describe(
        'Complete days of the STRATZ data by role fetched again; null: STRATZ_API_TOKEN not set',
      ),
    stratz: z
      .object({
        positions: z.number(),
        talents: z.number(),
        items: z.number(),
        lanes: z.number(),
      })
      .nullable()
      .describe('STRATZ rows stored; null: STRATZ_API_TOKEN not set'),
    details: count.describe('Match details saved'),
    stats: z.boolean().describe('Statistics recalculated'),
    errors: z
      .record(z.string(), z.string())
      .describe('Message of each failed step'),
  })
  .meta({ id: 'IngestionRun' });

export const ingestionStatusSchema = z
  .object({
    running: z.boolean().describe('A run holds the lock now'),
    lastRun: ingestionRunSchema
      .nullable()
      .describe('Summary of the last run that finished (null: none yet)'),
  })
  .meta({ id: 'IngestionStatus' });

export type IngestionStatus = z.infer<typeof ingestionStatusSchema>;
export type IngestionRun = z.infer<typeof ingestionRunSchema>;
