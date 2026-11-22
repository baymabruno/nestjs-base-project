import { Module } from '@nestjs/common';
import { RouterModule } from '@nestjs/core';
import { Dota2IngestionRunModule } from './ingestion/ingestion-run.module.js';
import { Dota2StatsModule } from './stats/stats.module.js';

/**
 * Dota 2 in the API: the statistics of the current patch and the collection
 * started by a scheduler, under /api/v1/dota2
 */
@Module({
  imports: [
    Dota2StatsModule,
    Dota2IngestionRunModule,
    RouterModule.register([
      { path: 'dota2', children: [Dota2StatsModule, Dota2IngestionRunModule] },
    ]),
  ],
})
export class Dota2Module {}
