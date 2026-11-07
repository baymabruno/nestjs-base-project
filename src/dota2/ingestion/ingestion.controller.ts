import { Controller, Get, Query, Res } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { IngestionAuth } from '../../ingestion/ingestion-auth.decorator.js';
import { IngestionTriggerService } from '../../ingestion/ingestion-trigger.service.js';
import {
  ingestionRunQuerySchema,
  ingestionStartSchema,
  type IngestionRunQuery,
  type IngestionStart,
} from '../../ingestion/ingestion.schemas.js';
import { JobStateService } from '../../ingestion/job-state.service.js';
import {
  ingestionStatusSchema,
  type IngestionStatus,
} from './ingestion-run.schemas.js';
import { IngestionRunService, LOCK } from './ingestion-run.service.js';

// the collection of Dota 2 started by a scheduler, instead of the worker
@ApiTags('Dota 2 ingestion')
@Controller('/ingestion')
@IngestionAuth()
export class Dota2IngestionController {
  constructor(
    private readonly trigger: IngestionTriggerService,
    private readonly runs: IngestionRunService,
    private readonly jobs: JobStateService,
  ) {}

  @Get('/run')
  @ApiOkResponse({
    description:
      'Idle: a collection run (what the worker does) started in the background; the answer does not wait for it (see /dota2/ingestion/status)',
    standardSchema: ingestionStartSchema,
  })
  @ApiAcceptedResponse({
    description: 'A run is still in progress: none started',
    standardSchema: ingestionStartSchema,
  })
  @ApiServiceUnavailableResponse({
    description: 'The Cloud Run job (INGESTION_JOB) did not start',
  })
  async run(
    @Query({ schema: ingestionRunQuerySchema }) query: IngestionRunQuery,
    @Res({ passthrough: true }) response: Response,
  ): Promise<IngestionStart> {
    // Express answers HEAD with this route too (without the body): some
    // schedulers call with HEAD, and it starts the run the same way
    const result = await this.trigger.start(this.runs, query);
    // 200: started now; 202: the previous run is still in progress
    response.status(result.status === 'started' ? 200 : 202);
    return result;
  }

  @Get('/status')
  @ApiOkResponse({
    description: 'Whether a run is in progress and the summary of the last one',
    standardSchema: ingestionStatusSchema,
  })
  async status(): Promise<IngestionStatus> {
    const [running, state] = await Promise.all([
      this.jobs.isLocked(LOCK),
      this.jobs.getState(LOCK),
    ]);
    return {
      running,
      lastRun: (state?.lastResult as IngestionStatus['lastRun']) ?? null,
    };
  }
}
