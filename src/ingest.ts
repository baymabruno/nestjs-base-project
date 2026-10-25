import { ConflictException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { createAppLogger } from './common/app-logger.js';
import { Env } from './config/env.validation.js';
import { IngestModule } from './ingest.module.js';
import { IngestionRunService } from './ingestion/ingestion-run.service.js';

// One collection run, then exit: the Cloud Run job started by
// GET /api/v1/ingestion/run (node dist/ingest.js). INGESTION_MINUTES is the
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

  try {
    const result = await app.get(IngestionRunService).run({ minutes });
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
