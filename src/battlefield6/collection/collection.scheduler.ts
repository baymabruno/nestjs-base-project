import {
  ConflictException,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Env } from '../../config/env.validation.js';
import { Battlefield6RunService } from './collection-run.service.js';

const MINUTE_MS = 60 * 1000;

/**
 * The worker (development): a collection run of Battlefield 6 at start and
 * every BF6_INTERVAL_MINUTES. In production nothing runs on its own: the
 * scheduler calls GET /api/v1/battlefield-6/ingestion/run.
 */
@Injectable()
export class Battlefield6Scheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(Battlefield6Scheduler.name);

  constructor(
    private readonly runs: Battlefield6RunService,
    private readonly registry: SchedulerRegistry,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onApplicationBootstrap() {
    const minutes = this.config.get('BF6_INTERVAL_MINUTES', { infer: true });
    this.registry.addInterval(
      'battlefield-6',
      setInterval(() => void this.run(), minutes * MINUTE_MS),
    );
    void this.run();
  }

  /** A run; one still in progress (the lock) skips this one */
  async run(): Promise<void> {
    try {
      await this.runs.run({ minutes: 15 });
    } catch (error) {
      if (error instanceof ConflictException) return;
      this.logger.error(
        `Battlefield 6 collection failed: ${(error as Error).message}`,
      );
    }
  }
}
