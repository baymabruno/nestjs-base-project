import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { workerEnvSchema } from './config/env.validation.js';
import { Battlefield6SchedulerModule } from './battlefield6/collection/collection-scheduler.module.js';
import { Dota2IngestionModule } from './dota2/ingestion/ingestion.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

/**
 * Worker process (development): collects Dota 2 and Battlefield 6 on its own
 * schedule (no HTTP server)
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validationSchema: workerEnvSchema }),
    ScheduleModule.forRoot(),
    PrismaModule,
    Dota2IngestionModule,
    Battlefield6SchedulerModule,
  ],
})
export class WorkerModule {}
