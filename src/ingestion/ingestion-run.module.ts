import { Module } from '@nestjs/common';
import { GameDataModule } from '../game-data/game-data.module.js';
import { MatchesModule } from '../matches/matches.module.js';
import { OpenDotaModule } from '../opendota/opendota.module.js';
import { StatsModule } from '../stats/stats.module.js';
import { StratzModule } from '../stratz/stratz.module.js';
import { IngestionRunService } from './ingestion-run.service.js';
import { IngestionTokenGuard } from './ingestion-token.guard.js';
import { IngestionController } from './ingestion.controller.js';
import { IngestionService } from './ingestion.service.js';
import { JobStateService } from './job-state.service.js';

/**
 * The collection inside the API (POST /api/v1/ingestion/run), for hosts
 * without a long-running worker. Without the scheduler of IngestionModule.
 */
@Module({
  imports: [
    OpenDotaModule,
    GameDataModule,
    MatchesModule,
    StatsModule,
    StratzModule,
  ],
  controllers: [IngestionController],
  providers: [
    IngestionService,
    IngestionRunService,
    JobStateService,
    IngestionTokenGuard,
  ],
})
export class IngestionRunModule {}
