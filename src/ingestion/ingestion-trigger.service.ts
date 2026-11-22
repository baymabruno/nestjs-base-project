import {
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from '../config/env.validation.js';
import { IngestionRunner } from './ingestion-runner.js';
import { IngestionRunQuery, IngestionStart } from './ingestion.schemas.js';
import { JobStateService } from './job-state.service.js';

// credentials of the service account of the Cloud Run instance
const METADATA_TOKEN_URL =
  'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';
const CLOUD_RUN_API = 'https://run.googleapis.com/v2';
// a run just started holds this lock while the Cloud Run job boots (it takes
// the run lock only a few seconds later): a call in between gets "running"
const START_LOCK_MS = 2 * 60 * 1000;

/**
 * Starts the collection run of a game and returns at once, so the scheduler
 * does not wait (GET /api/v1/<game>/ingestion/run). On Cloud Run, where the
 * CPU stops after the response, it starts the Cloud Run job INGESTION_JOB,
 * which runs the collection of the game (INGESTION_GAME) in its own container
 * (src/ingest.ts); elsewhere (docker compose), it runs it in the background
 * of this process. With INGESTION_RUN_ENABLED false it starts nothing (404).
 */
@Injectable()
export class IngestionTriggerService {
  private readonly logger = new Logger(IngestionTriggerService.name);
  private readonly job?: string;
  private readonly enabled: boolean;

  constructor(
    private readonly jobs: JobStateService,
    config: ConfigService<Env, true>,
  ) {
    this.job = config.get('INGESTION_JOB', { infer: true });
    // on unless set to false
    this.enabled =
      config.get('INGESTION_RUN_ENABLED', { infer: true }) !== false;
  }

  async start<Query extends IngestionRunQuery>(
    runner: IngestionRunner<Query>,
    query: Query,
    now = new Date(),
  ): Promise<IngestionStart> {
    // the collection runs elsewhere: a call here by mistake starts nothing
    if (!this.enabled) {
      throw new NotFoundException(
        'The collection does not run in this deployment (INGESTION_RUN_ENABLED=false)',
      );
    }
    // a run in progress (or just started): the scheduler is answered, and
    // nothing starts; the run itself checks the lock too
    const running =
      (await this.jobs.isLocked(runner.lock, now)) ||
      !(await this.jobs.tryLock(`${runner.lock}-start`, START_LOCK_MS, now));
    if (running) return { status: 'running' };

    if (this.job) {
      await this.startJob(this.job, runner, query);
      return { status: 'started', mode: 'job', startedAt: now.toISOString() };
    }

    void runner.run(query).catch((error: Error) => {
      // another run took the lock in the meantime, or the run failed
      this.logger.warn(
        `Background collection run (${runner.game}): ${error.message}`,
      );
    });
    return {
      status: 'started',
      mode: 'background',
      startedAt: now.toISOString(),
    };
  }

  /**
   * Executes the Cloud Run job, with the game as INGESTION_GAME, the minutes
   * as INGESTION_MINUTES and the other parameters of the game (jobEnv)
   */
  private async startJob<Query extends IngestionRunQuery>(
    job: string,
    runner: IngestionRunner<Query>,
    query: Query,
  ): Promise<void> {
    const extra = Object.entries(runner.jobEnv?.(query) ?? {}).map(
      ([name, value]) => ({ name, value }),
    );
    try {
      const credentials = await fetch(METADATA_TOKEN_URL, {
        headers: { 'Metadata-Flavor': 'Google' },
      });
      if (!credentials.ok) {
        throw new Error(`metadata server answered ${credentials.status}`);
      }
      const { access_token: token } = (await credentials.json()) as {
        access_token: string;
      };

      const response = await fetch(`${CLOUD_RUN_API}/${job}:run`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          overrides: {
            containerOverrides: [
              {
                env: [
                  { name: 'INGESTION_GAME', value: runner.game },
                  { name: 'INGESTION_MINUTES', value: String(query.minutes) },
                  ...extra,
                ],
              },
            ],
          },
        }),
      });
      if (!response.ok) {
        throw new Error(
          `Cloud Run answered ${response.status}: ${(await response.text()).slice(0, 300)}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Collection job of ${runner.game} not started: ${(error as Error).message}`,
      );
      throw new ServiceUnavailableException('The collection job did not start');
    }
  }
}
