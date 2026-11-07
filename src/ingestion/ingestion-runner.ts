import { IngestionRunQuery } from './ingestion.schemas.js';

/** The games with a collection: the prefix of their routes */
export const GAMES = ['dota2', 'battlefield-6'] as const;
export type Game = (typeof GAMES)[number];

/** What every collection run reports, besides its own counts */
export interface IngestionRunSummary {
  /** false when a step failed */
  ok: boolean;
  /** message of each failed step */
  errors: Record<string, string>;
}

/**
 * The collection of a game, started by its route (GET
 * /api/v1/<game>/ingestion/run) or by the Cloud Run job (src/ingest.ts)
 */
export interface IngestionRunner {
  readonly game: Game;
  /** name of the lock in job_states: one run of the game at a time */
  readonly lock: string;
  /** Rejects with a ConflictException when another run holds the lock */
  run(query: IngestionRunQuery, now?: Date): Promise<IngestionRunSummary>;
}
