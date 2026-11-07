import {
  Controller,
  Get,
  NotFoundException,
  Query,
  Res,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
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
  siteCacheClearSchema,
  type IngestionRunQuery,
  type IngestionStart,
  type IngestionStatus,
  type SiteCacheClear,
} from './ingestion-run.schemas.js';
import { LOCK } from './ingestion-run.service.js';
import { IngestionTokenGuard } from './ingestion-token.guard.js';
import { IngestionTriggerService } from './ingestion-trigger.service.js';
import { JobStateService } from './job-state.service.js';
import { SiteCacheService } from './site-cache.service.js';
import type { Response } from 'express';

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
    private readonly siteCache: SiteCacheService,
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
    @Res({ passthrough: true }) response: Response,
  ): Promise<IngestionStart> {
    // Express answers HEAD with this route too (without the body): some
    // schedulers call with HEAD, and it starts the run the same way
    const result = await this.trigger.start(query);
    // 200: started now; 202: the previous run is still in progress
    response.status(result.status === 'started' ? 200 : 202);
    return result;
  }

  /**
   * Clears the cache of the website at SITE_URL, as each collection does at
   * the end: for a collection run elsewhere (./setup.sh backfill on another
   * machine), whose cache clearing reaches only its own website
   */
  @Get('/clear-cache')
  @ApiOkResponse({
    description: 'The website cleared its cache',
    standardSchema: siteCacheClearSchema,
  })
  @ApiServiceUnavailableResponse({
    description: 'The website did not clear its cache (see the API log)',
  })
  async clearCache(): Promise<SiteCacheClear> {
    const result = await this.siteCache.clear();
    if (result === 'disabled')
      throw new NotFoundException('SITE_URL is not set');
    if (result === 'failed') {
      throw new ServiceUnavailableException(
        'The website did not clear its cache',
      );
    }
    return { cleared: true };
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
