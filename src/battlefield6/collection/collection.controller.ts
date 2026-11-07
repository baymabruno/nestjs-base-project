import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Res,
} from '@nestjs/common';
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
import { BF6_LOCK, Battlefield6RunService } from './collection-run.service.js';
import {
  battlefield6StatusSchema,
  playersImportResultSchema,
  playersImportSchema,
  type Battlefield6Status,
  type PlayersImport,
  type PlayersImportResult,
} from './collection.schemas.js';

// the collection of Battlefield 6 started by a scheduler, and the seed list
@ApiTags('Battlefield 6 ingestion')
@Controller('/ingestion')
@IngestionAuth()
export class Battlefield6IngestionController {
  constructor(
    private readonly trigger: IngestionTriggerService,
    private readonly runs: Battlefield6RunService,
    private readonly jobs: JobStateService,
  ) {}

  @Get('/run')
  @ApiOkResponse({
    description:
      'Idle: a collection run started in the background; the answer does not wait for it (see /battlefield-6/ingestion/status)',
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
    // HEAD starts it too, as the route of Dota 2
    const result = await this.trigger.start(this.runs, query);
    response.status(result.status === 'started' ? 200 : 202);
    return result;
  }

  @Get('/status')
  @ApiOkResponse({
    description: 'Whether a run is in progress and the summary of the last one',
    standardSchema: battlefield6StatusSchema,
  })
  async status(): Promise<Battlefield6Status> {
    const [running, state] = await Promise.all([
      this.jobs.isLocked(BF6_LOCK),
      this.jobs.getState(BF6_LOCK),
    ]);
    return {
      running,
      lastRun: (state?.lastResult as Battlefield6Status['lastRun']) ?? null,
    };
  }

  /**
   * The seed list: players added to the sample by the ids or the names
   * (looked up one by one, with the profiles stored)
   */
  @Post('/players')
  @HttpCode(200)
  @ApiOkResponse({
    description: 'Players added to the sample and the names not found',
    standardSchema: playersImportResultSchema,
  })
  importPlayers(
    @Body({ schema: playersImportSchema }) body: PlayersImport,
  ): Promise<PlayersImportResult> {
    return this.runs.importPlayers(body);
  }
}
