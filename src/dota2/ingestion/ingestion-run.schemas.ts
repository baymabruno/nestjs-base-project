import { z } from 'zod';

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
