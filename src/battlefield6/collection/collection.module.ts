import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from '../../config/env.validation.js';
import { IngestionModule } from '../../ingestion/ingestion.module.js';
import { GameToolsClient } from '../gametools/gametools.client.js';
import { RateLimiterService } from '../gametools/rate-limiter.service.js';
import { MetaAggregationService } from '../stats/meta-aggregation.service.js';
import { SymggClient } from '../symgg/symgg.client.js';
import { Battlefield6RunService } from './collection-run.service.js';
import { Battlefield6IngestionController } from './collection.controller.js';
import { DiscoveryService } from './discovery.service.js';
import { PlayersService } from './players.service.js';
import { SeasonsService } from './seasons.service.js';
import { WeaponSpecsService } from './weapon-specs.service.js';

/**
 * The collection of Battlefield 6: the profiles of the sample (GameTools),
 * the seasons and the weapon attributes (Sym.gg), started by a scheduler
 * (GET /api/v1/battlefield-6/ingestion/run) or by the Cloud Run job
 */
@Module({
  imports: [
    IngestionModule,
    HttpModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        // Sym.gg uses its own full URL (SYMGG_DATA_URL)
        baseURL: config.get('GAMETOOLS_API_URL', { infer: true }),
        // a profile takes a second or two, at times much more
        timeout: 60000,
      }),
    }),
  ],
  controllers: [Battlefield6IngestionController],
  providers: [
    RateLimiterService,
    GameToolsClient,
    DiscoveryService,
    MetaAggregationService,
    SymggClient,
    WeaponSpecsService,
    SeasonsService,
    PlayersService,
    Battlefield6RunService,
  ],
  exports: [
    PlayersService,
    DiscoveryService,
    SeasonsService,
    MetaAggregationService,
    Battlefield6RunService,
  ],
})
export class Battlefield6CollectionModule {}
