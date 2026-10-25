import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from '../config/env.validation.js';
import { IngestionRun, IngestionRunQuery } from './ingestion-run.schemas.js';
import { HOUR_MS, IngestionService } from './ingestion.service.js';
import { JobStateService } from './job-state.service.js';

export const LOCK = 'ingestion';
const GAME_DATA = 'game-data';
const STRATZ = 'stratz';
const DAY_MS = 24 * HOUR_MS;
// the lock outlives the longest run, so it never expires while one runs
const LOCK_MARGIN_MS = 2 * 60 * 1000;

/**
 * One collection run, the work of the worker for a scheduler that calls
 * POST /api/v1/ingestion/run: game data (daily), cleanup, new matches, STRATZ
 * (every STRATZ_INTERVAL_HOURS), match details (until INGESTION_MAX_SECONDS)
 * and the statistics. A failed step is reported and the run goes on.
 */
@Injectable()
export class IngestionRunService {
  private readonly logger = new Logger(IngestionRunService.name);
  private readonly maxMs: number;
  private readonly stratzIntervalMs: number;

  constructor(
    private readonly ingestion: IngestionService,
    private readonly jobs: JobStateService,
    config: ConfigService<Env, true>,
  ) {
    this.maxMs = config.get('INGESTION_MAX_SECONDS', { infer: true }) * 1000;
    this.stratzIntervalMs =
      config.get('STRATZ_INTERVAL_HOURS', { infer: true }) * HOUR_MS;
  }

  async run(
    { minutes }: IngestionRunQuery,
    now = new Date(),
  ): Promise<IngestionRun> {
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
    // a job that runs only after its interval, and records when it ran
    const whenDue = async <T>(
      name: string,
      intervalMs: number,
      job: () => Promise<T>,
    ): Promise<T | null> => {
      if (!(await this.jobs.isDue(name, intervalMs, now))) return null;
      return step(name, async () => {
        const result = await job();
        await this.jobs.markRun(name, now);
        return result;
      });
    };

    try {
      const gameData = await whenDue(GAME_DATA, DAY_MS, async () => {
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
        ? await whenDue(STRATZ, this.stratzIntervalMs, () =>
            this.ingestion.syncStratzStats(),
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
        stratz,
        details,
        stats: stats ?? false,
        errors,
      };
      this.logger.log(
        `Collection run: ${proMatches ?? '-'} pro, ${publicMatches ?? '-'} public, ${details ?? '-'} details in ${result.durationMs}ms`,
      );
      // GET /api/v1/ingestion/status shows it
      await this.jobs.saveResult(LOCK, result);
      return result;
    } finally {
      await this.jobs.unlock(LOCK);
    }
  }
}
