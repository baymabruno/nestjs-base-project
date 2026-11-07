import { z } from 'zod';

// answers shared by the collection routes of every game

export const ingestionRunQuerySchema = z
  .strictObject({
    minutes: z.coerce
      .number()
      .int()
      .min(1)
      .max(60)
      .default(15)
      .describe(
        'Minutes until the next run: the share of the daily quota of the source used by this run',
      ),
  })
  .meta({ id: 'IngestionRunQuery' });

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

export const siteCacheClearSchema = z
  .object({ cleared: z.literal(true) })
  .meta({ id: 'SiteCacheClear' });

export type IngestionStart = z.infer<typeof ingestionStartSchema>;
export type SiteCacheClear = z.infer<typeof siteCacheClearSchema>;
export type IngestionRunQuery = z.infer<typeof ingestionRunQuerySchema>;
