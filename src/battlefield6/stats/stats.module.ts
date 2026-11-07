import { Module } from '@nestjs/common';
import { Battlefield6CollectionModule } from '../collection/collection.module.js';
import { PlayersQueryService } from './players-query.service.js';
import { Battlefield6StatsController } from './stats.controller.js';
import { WeaponsService } from './weapons.service.js';

@Module({
  imports: [Battlefield6CollectionModule],
  controllers: [Battlefield6StatsController],
  providers: [WeaponsService, PlayersQueryService],
})
export class Battlefield6StatsModule {}
