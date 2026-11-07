import { ConflictException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { Battlefield6RunService } from './battlefield6/collection/collection-run.service.js';
import { createAppLogger } from './common/app-logger.js';
import { Env } from './config/env.validation.js';
import { IngestionRunService } from './dota2/ingestion/ingestion-run.service.js';
import { IngestModule } from './ingest.module.js';
import {
  GAMES,
  type Game,
  IngestionRunner,
} from './ingestion/ingestion-runner.js';

// One collection run, then exit: the Cloud Run job started by
// GET /api/v1/<game>/ingestion/run (node dist/ingest.js). INGESTION_GAME is
// the game (dota2 or battlefield-6, default dota2); INGESTION_MINUTES is the
// time until the next run (the share of the OpenDota quota), default 15.
async function bootstrap() {
  const app = await NestFactory.createApplicationContext(IngestModule, {
    bufferLogs: true,
  });
  app.useLogger(
    createAppLogger(app.get<ConfigService<Env, true>>(ConfigService)),
  );
  const logger = new Logger('Ingest');
  const minutes = Number(process.env.INGESTION_MINUTES) || 15;
  const game = (process.env.INGESTION_GAME || 'dota2') as Game;

  try {
    if (!GAMES.includes(game)) throw new Error(`Unknown game: ${game}`);
    const runner: IngestionRunner =
      game === 'battlefield-6'
        ? app.get(Battlefield6RunService)
        : app.get(IngestionRunService);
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
