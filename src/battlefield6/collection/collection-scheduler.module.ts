import { Module } from '@nestjs/common';
import { Battlefield6CollectionModule } from './collection.module.js';
import { Battlefield6Scheduler } from './collection.scheduler.js';

/** The collection of Battlefield 6 on its own schedule: the worker process */
@Module({
  imports: [Battlefield6CollectionModule],
  providers: [Battlefield6Scheduler],
})
export class Battlefield6SchedulerModule {}
