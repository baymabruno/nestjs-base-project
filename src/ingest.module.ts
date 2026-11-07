import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { workerEnvSchema } from './config/env.validation.js';
import { Battlefield6CollectionModule } from './battlefield6/collection/collection.module.js';
import { Dota2IngestionRunModule } from './dota2/ingestion/ingestion-run.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

/** One collection run and exit: the Cloud Run job (see src/ingest.ts) */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validationSchema: workerEnvSchema }),
    PrismaModule,
    Dota2IngestionRunModule,
    Battlefield6CollectionModule,
  ],
})
export class IngestModule {}
