import { Controller, Get, Query, Req, Res, UseGuards } from '@nestjs/common';
import {
  ApiAcceptedResponse,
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
import type { Request, Response } from 'express';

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
  @ApiOkResponse({
    description:
      'Idle: a collection run (what the worker does) started in the background; the answer does not wait for it (see /ingestion/status)',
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
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<IngestionStart | undefined> {
    // Express answers HEAD with the GET route: a check of the URL (e.g. by a
    // scheduler or a monitor) must not start a run
    if (request.method === 'HEAD') {
      response.status(204);
      return undefined;
    }
    const result = await this.trigger.start(query);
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
