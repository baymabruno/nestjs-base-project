import { Module } from '@nestjs/common';
import { GameDataModule } from '../game-data/game-data.module.js';
import { MatchesModule } from '../matches/matches.module.js';
import { OpenDotaModule } from '../opendota/opendota.module.js';
import { StatsModule } from '../stats/stats.module.js';
import { StratzModule } from '../stratz/stratz.module.js';
import { IngestionScheduler } from './ingestion.scheduler.js';
import { IngestionService } from './ingestion.service.js';
import { SiteCacheService } from './site-cache.service.js';

@Module({
  imports: [
    OpenDotaModule,
    GameDataModule,
    MatchesModule,
    StatsModule,
    StratzModule,
  ],
  providers: [IngestionService, IngestionScheduler, SiteCacheService],
})
export class IngestionModule {}
