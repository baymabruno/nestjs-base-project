import { Controller, Get, HttpCode, Query, UseGuards } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiConflictResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  ingestionRunQuerySchema,
  ingestionStartSchema,
  ingestionStatusSchema,
  type IngestionRunQuery,
  type IngestionStart,
  type IngestionStatus,
} from './ingestion-run.schemas.js';
import { LOCK } from './ingestion-run.service.js';
import { IngestionTokenGuard } from './ingestion-token.guard.js';
import { IngestionTriggerService } from './ingestion-trigger.service.js';
import { JobStateService } from './job-state.service.js';

const TOKEN_HEADER = {
  name: 'Authorization',
  description: 'Bearer <INGESTION_TOKEN>',
  required: true,
};

// the collection started by a scheduler, instead of the worker process
@ApiTags('Ingestion')
@Controller('/ingestion')
@UseGuards(IngestionTokenGuard)
@ApiHeader(TOKEN_HEADER)
@ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
@ApiNotFoundResponse({ description: 'INGESTION_TOKEN is not set' })
export class IngestionController {
  constructor(
    private readonly trigger: IngestionTriggerService,
    private readonly jobs: JobStateService,
  ) {}

  @Get('/run')
  @HttpCode(202)
  @ApiAcceptedResponse({
    description:
      'Collection run started in the background (what the worker does): the answer does not wait for it; see /ingestion/status',
    standardSchema: ingestionStartSchema,
  })
  @ApiConflictResponse({ description: 'Another run is in progress' })
  @ApiServiceUnavailableResponse({
    description: 'The Cloud Run job (INGESTION_JOB) did not start',
  })
  run(
    @Query({ schema: ingestionRunQuerySchema }) query: IngestionRunQuery,
  ): Promise<IngestionStart> {
    return this.trigger.start(query);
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
