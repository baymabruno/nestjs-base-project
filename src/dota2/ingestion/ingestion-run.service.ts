import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from '../../config/env.validation.js';
import { IngestionRunner } from '../../ingestion/ingestion-runner.js';
import { JobStateService } from '../../ingestion/job-state.service.js';
import {
  Dota2RunQuery,
  IngestionRun,
  periodDays,
} from './ingestion-run.schemas.js';
import { Dota2IngestionService } from './ingestion.service.js';

export const LOCK = 'ingestion';
const GAME_DATA = 'game-data';
const STRATZ = 'stratz';
// the lock outlives the longest run, so it never expires while one runs
const LOCK_MARGIN_MS = 2 * 60 * 1000;

/**
 * One collection run of Dota 2, for a scheduler that calls
 * GET /api/v1/dota2/ingestion/run
 * (or ./setup.sh backfill): game data, cleanup, new matches, STRATZ, match
 * details (until INGESTION_MAX_SECONDS) and the statistics, all of them in
 * every run. A failed step is reported and the run goes on.
 */
@Injectable()
export class Dota2RunService implements IngestionRunner<Dota2RunQuery> {
  readonly game = 'dota2';
  readonly lock = LOCK;
  private readonly logger = new Logger(Dota2RunService.name);
  private readonly maxMs: number;

  constructor(
    private readonly ingestion: Dota2IngestionService,
    private readonly jobs: JobStateService,
    config: ConfigService<Env, true>,
  ) {
    this.maxMs = config.get('INGESTION_MAX_SECONDS', { infer: true }) * 1000;
  }

  /** The period of the route, to the Cloud Run job, as STRATZ_DAYS */
  jobEnv({ period }: Dota2RunQuery): Record<string, string> {
    const days = period ? periodDays(period) : null;
    return days ? { STRATZ_DAYS: String(days) } : {};
  }

  async run(
    { minutes, period }: Dota2RunQuery,
    now = new Date(),
  ): Promise<IngestionRun> {
    // the period of the route; without it, STRATZ_DAYS (14 by default)
    const stratzDays = period ? periodDays(period) : null;
    const started = Date.now();
    const locked = await this.jobs.tryLock(
      LOCK,
      this.maxMs + LOCK_MARGIN_MS,
      now,
    );
    if (!locked) {
      throw new ConflictException('A collection run is already in progress');
    }

    const errors: Record<string, string> = {};
    const step = async <T>(
      name: string,
      job: () => Promise<T>,
    ): Promise<T | null> => {
      try {
        return await job();
      } catch (error) {
        errors[name] = (error as Error).message;
        this.logger.error(`${name} failed: ${errors[name]}`);
        return null;
      }
    };
    try {
      // every step runs in every call: how often is up to the caller (the
      // scheduler of the route), with no interval of its own
      const gameData = await step(GAME_DATA, async () => {
        await this.ingestion.syncGameData();
        return true;
      });
      const deleted = await step('cleanup', () =>
        this.ingestion.deleteExpiredMatches(now),
      );
      const proMatches = await step('proMatches', () =>
        this.ingestion.collectProMatches(now),
      );
      const publicMatches = await step('publicMatches', () =>
        this.ingestion.collectPublicMatchesSinceLast(now),
      );
      const stratz = this.ingestion.collectsPositionStats
        ? await step(STRATZ, () =>
            this.ingestion.syncStratzStats(stratzDays ?? undefined),
          )
        : null;
      const details = await step('details', () =>
        this.ingestion.fetchDetails(now, {
          minutes,
          deadline: started + this.maxMs,
        }),
      );
      const stats = await step('stats', async () => {
        await this.ingestion.refreshStats(now);
        return true;
      });

      const result: IngestionRun = {
        ok: Object.keys(errors).length === 0,
        startedAt: now.toISOString(),
        durationMs: Date.now() - started,
        gameData: gameData ?? false,
        deleted,
        proMatches,
        publicMatches,
        stratzDays: stratzDays ?? this.ingestion.stratzDays,
        stratz,
        details,
        stats: stats ?? false,
        errors,
      };
      this.logger.log(
        `Collection run: ${proMatches ?? '-'} pro, ${publicMatches ?? '-'} public, ${details ?? '-'} details in ${result.durationMs}ms`,
      );
      // GET /api/v1/dota2/ingestion/status shows it
      await this.jobs.saveResult(LOCK, result);
      return result;
    } finally {
      await this.jobs.unlock(LOCK);
    }
  }
}
