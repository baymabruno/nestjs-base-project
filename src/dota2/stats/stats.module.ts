import { Module } from '@nestjs/common';
import { AbilitiesService } from './abilities.service.js';
import { HeroService } from './hero.service.js';
import { MetaService } from './meta.service.js';
import { RoleItemsQueryService } from './role-items.service.js';
import { RolesService } from './roles.service.js';
import { Dota2StatsController } from './stats.controller.js';
import { StatsService } from './stats.service.js';

@Module({
  controllers: [Dota2StatsController],
  providers: [
    StatsService,
    MetaService,
    HeroService,
    RolesService,
    AbilitiesService,
    RoleItemsQueryService,
  ],
  exports: [StatsService],
})
export class Dota2StatsModule {}
