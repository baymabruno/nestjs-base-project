import { Controller, HttpCode, Post, Query, UseGuards } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  ingestionRunQuerySchema,
  ingestionRunSchema,
  type IngestionRun,
  type IngestionRunQuery,
} from './ingestion-run.schemas.js';
import { IngestionRunService } from './ingestion-run.service.js';
import { IngestionTokenGuard } from './ingestion-token.guard.js';

// the collection run by a scheduler, instead of the worker process
@ApiTags('Ingestion')
@Controller('/ingestion')
export class IngestionController {
  constructor(private readonly runs: IngestionRunService) {}

  @Post('/run')
  @HttpCode(200)
  @UseGuards(IngestionTokenGuard)
  @ApiHeader({
    name: 'Authorization',
    description: 'Bearer <INGESTION_TOKEN>',
    required: true,
  })
  @ApiOkResponse({
    description:
      'One collection run (what the worker does): new matches, details, STRATZ and the statistics',
    standardSchema: ingestionRunSchema,
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiNotFoundResponse({ description: 'INGESTION_TOKEN is not set' })
  @ApiConflictResponse({ description: 'Another run is in progress' })
  run(
    @Query({ schema: ingestionRunQuerySchema }) query: IngestionRunQuery,
  ): Promise<IngestionRun> {
    return this.runs.run(query);
  }
}
