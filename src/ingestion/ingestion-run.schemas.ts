import { z } from 'zod';

export const ingestionRunQuerySchema = z
  .strictObject({
    minutes: z.coerce
      .number()
      .int()
      .min(1)
      .max(60)
      .default(15)
      .describe(
        'Minutes until the next run: the share of the daily OpenDota quota used for match details',
      ),
  })
  .meta({ id: 'IngestionRunQuery' });

const count = z.number().nullable().describe('Null when the step failed');

export const ingestionRunSchema = z
  .object({
    ok: z.boolean().describe('False when a step failed (see errors)'),
    startedAt: z.iso.datetime(),
    durationMs: z.number(),
    gameData: z
      .boolean()
      .describe('Heroes, items and patches synced (once a day)'),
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
      .describe(
        'STRATZ rows stored (every STRATZ_INTERVAL_HOURS); null: not due',
      ),
    details: count.describe('Match details saved'),
    stats: z.boolean().describe('Statistics recalculated'),
    errors: z
      .record(z.string(), z.string())
      .describe('Message of each failed step'),
  })
  .meta({ id: 'IngestionRun' });

export const ingestionStartSchema = z
  .discriminatedUnion('status', [
    z.object({
      status: z.literal('started').describe('A run started (HTTP 200)'),
      mode: z
        .enum(['job', 'background'])
        .describe(
          'job: a Cloud Run job (INGESTION_JOB); background: this process',
        ),
      startedAt: z.iso.datetime(),
    }),
    z.object({
      status: z
        .literal('running')
        .describe('A run was already in progress: none started (HTTP 202)'),
    }),
  ])
  .meta({ id: 'IngestionStart' });

export const ingestionStatusSchema = z
  .object({
    running: z.boolean().describe('A run holds the lock now'),
    lastRun: ingestionRunSchema
      .nullable()
      .describe('Summary of the last run that finished (null: none yet)'),
  })
  .meta({ id: 'IngestionStatus' });

export const siteCacheClearSchema = z
  .object({ cleared: z.literal(true) })
  .meta({ id: 'SiteCacheClear' });

export type IngestionStart = z.infer<typeof ingestionStartSchema>;
export type SiteCacheClear = z.infer<typeof siteCacheClearSchema>;
export type IngestionStatus = z.infer<typeof ingestionStatusSchema>;
export type IngestionRunQuery = z.infer<typeof ingestionRunQuerySchema>;
export type IngestionRun = z.infer<typeof ingestionRunSchema>;
