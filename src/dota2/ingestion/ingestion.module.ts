import { Module } from '@nestjs/common';
import { IngestionModule } from '../../ingestion/ingestion.module.js';
import { GameDataModule } from '../game-data/game-data.module.js';
import { MatchesModule } from '../matches/matches.module.js';
import { OpenDotaModule } from '../opendota/opendota.module.js';
import { Dota2StatsModule } from '../stats/stats.module.js';
import { StratzModule } from '../stratz/stratz.module.js';
import { Dota2Scheduler } from './ingestion.scheduler.js';
import { Dota2IngestionService } from './ingestion.service.js';

/** The collection of Dota 2 on its own schedule: the worker process */
@Module({
  imports: [
    IngestionModule,
    OpenDotaModule,
    GameDataModule,
    MatchesModule,
    Dota2StatsModule,
    StratzModule,
  ],
  providers: [Dota2IngestionService, Dota2Scheduler],
})
export class Dota2IngestionModule {}
