import { Module } from '@nestjs/common';
import { IngestionTokenGuard } from './ingestion-token.guard.js';
import { IngestionTriggerService } from './ingestion-trigger.service.js';
import { IngestionController } from './ingestion.controller.js';
import { JobStateService } from './job-state.service.js';
import { SiteCacheService } from './site-cache.service.js';

/**
 * What the collections of every game share: the locks and summaries of the
 * runs (job_states), their start by a scheduler, the token of the routes and
 * the cache of the website
 */
@Module({
  controllers: [IngestionController],
  providers: [
    JobStateService,
    SiteCacheService,
    IngestionTriggerService,
    IngestionTokenGuard,
  ],
  exports: [
    JobStateService,
    SiteCacheService,
    IngestionTriggerService,
    IngestionTokenGuard,
  ],
})
export class IngestionModule {}
