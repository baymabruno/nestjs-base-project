import { Module } from '@nestjs/common';
import { RouterModule } from '@nestjs/core';
import { Battlefield6CollectionModule } from './collection/collection.module.js';
import { Battlefield6StatsModule } from './stats/stats.module.js';

/**
 * Battlefield 6 in the API: the weapons of the current season, the players
 * and the collection started by a scheduler, under /api/v1/battlefield-6
 */
@Module({
  imports: [
    Battlefield6StatsModule,
    Battlefield6CollectionModule,
    RouterModule.register([
      {
        path: 'battlefield-6',
        children: [Battlefield6StatsModule, Battlefield6CollectionModule],
      },
    ]),
  ],
})
export class Battlefield6Module {}
