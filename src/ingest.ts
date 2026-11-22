import { ConflictException, Logger, Type } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { Battlefield6RunService } from './battlefield6/collection/collection-run.service.js';
import { createAppLogger } from './common/app-logger.js';
import { Env } from './config/env.validation.js';
import { type Game } from './config/games.js';
import { Dota2RunService } from './dota2/ingestion/ingestion-run.service.js';
import { IngestModule } from './ingest.module.js';
import { IngestionRunner } from './ingestion/ingestion-runner.js';

// the collection of each game, by the prefix of its routes (INGESTION_GAME)
const RUNNERS: Record<Game, Type<IngestionRunner>> = {
  dota2: Dota2RunService,
  'battlefield-6': Battlefield6RunService,
};

// One collection run, then exit: the Cloud Run job started by
// GET /api/v1/<game>/ingestion/run (node dist/ingest.js). INGESTION_GAME is
// the game (dota2 or battlefield-6; default the GAME of the container, else
// dota2); INGESTION_MINUTES is the time until the next run (the share of the
// OpenDota quota), default 15.
async function bootstrap() {
  const app = await NestFactory.createApplicationContext(IngestModule, {
    bufferLogs: true,
  });
  app.useLogger(
    createAppLogger(app.get<ConfigService<Env, true>>(ConfigService)),
  );
  const logger = new Logger('Ingest');
  const minutes = Number(process.env.INGESTION_MINUTES) || 15;
  const game =
    process.env.INGESTION_GAME || process.env.GAME || ('dota2' satisfies Game);

  try {
    const runnerType = Object.hasOwn(RUNNERS, game)
      ? RUNNERS[game as Game]
      : null;
    if (!runnerType) throw new Error(`Unknown game: ${game}`);
    const runner = app.get(runnerType);
    const result = await runner.run({ minutes });
    if (!result.ok)
      logger.warn(`Finished with errors: ${JSON.stringify(result.errors)}`);
  } catch (error) {
    // another run holds the lock: nothing to do
    if (!(error instanceof ConflictException)) {
      logger.error((error as Error).message);
      process.exitCode = 1;
    } else {
      logger.log('Another collection run is in progress');
    }
  } finally {
    await app.close();
  }
}
await bootstrap();
