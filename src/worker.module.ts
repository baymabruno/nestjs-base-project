import { Module } from '@nestjs/common';
import { ConditionalModule, ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { workerEnvSchema } from './config/env.validation.js';
import { servesGame } from './config/games.js';
import { Battlefield6SchedulerModule } from './battlefield6/collection/collection-scheduler.module.js';
import { Dota2IngestionModule } from './dota2/ingestion/ingestion.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

/**
 * Worker process (development): collects Dota 2 and Battlefield 6 on its own
 * schedule (no HTTP server). A container per game (GAME) collects only its
 * game; without GAME, both
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validationSchema: workerEnvSchema }),
    ScheduleModule.forRoot(),
    PrismaModule,
    ConditionalModule.registerWhen(Dota2IngestionModule, (env) =>
      servesGame('dota2', env),
    ),
    ConditionalModule.registerWhen(Battlefield6SchedulerModule, (env) =>
      servesGame('battlefield-6', env),
    ),
  ],
})
export class WorkerModule {}
