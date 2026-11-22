import { Module } from '@nestjs/common';
import { IngestionModule } from '../../ingestion/ingestion.module.js';
import { GameDataModule } from '../game-data/game-data.module.js';
import { MatchesModule } from '../matches/matches.module.js';
import { OpenDotaModule } from '../opendota/opendota.module.js';
import { Dota2StatsModule } from '../stats/stats.module.js';
import { StratzModule } from '../stratz/stratz.module.js';
import { Dota2RunService } from './ingestion-run.service.js';
import { Dota2IngestionController } from './ingestion.controller.js';
import { Dota2IngestionService } from './ingestion.service.js';

/**
 * The collection of Dota 2 started by a scheduler (GET
 * /api/v1/dota2/ingestion/run), for hosts without a long-running worker, and
 * the run of the Cloud Run job (src/ingest.ts). Without the scheduler of
 * Dota2IngestionModule.
 */
@Module({
  imports: [
    IngestionModule,
    OpenDotaModule,
    GameDataModule,
    MatchesModule,
    Dota2StatsModule,
    StratzModule,
  ],
  controllers: [Dota2IngestionController],
  providers: [Dota2IngestionService, Dota2RunService],
  exports: [Dota2RunService],
})
export class Dota2IngestionRunModule {}
