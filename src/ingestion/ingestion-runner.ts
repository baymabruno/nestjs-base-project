import type { Game } from '../config/games.js';
import { IngestionRunQuery } from './ingestion.schemas.js';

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
export interface IngestionRunner<
  Query extends IngestionRunQuery = IngestionRunQuery,
> {
  /** prefix of the routes of the game: dota2, battlefield-6 */
  readonly game: Game;
  /** name of the lock in job_states: one run of the game at a time */
  readonly lock: string;
  /** Rejects with a ConflictException when another run holds the lock */
  run(query: Query, now?: Date): Promise<IngestionRunSummary>;
  /**
   * Variables of the Cloud Run job for the parameters of the route of the
   * game besides the minutes (src/ingest.ts reads them as the settings)
   */
  jobEnv?(query: Query): Record<string, string>;
}
