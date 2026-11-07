import { applyDecorators, UseGuards } from '@nestjs/common';
import {
  ApiHeader,
  ApiNotFoundResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { IngestionTokenGuard } from './ingestion-token.guard.js';

/**
 * Routes of the collection, called by a scheduler: only with
 * "Authorization: Bearer <INGESTION_TOKEN>"
 */
export const IngestionAuth = () =>
  applyDecorators(
    UseGuards(IngestionTokenGuard),
    ApiHeader({
      name: 'Authorization',
      description: 'Bearer <INGESTION_TOKEN>',
      required: true,
    }),
    ApiUnauthorizedResponse({ description: 'Missing or invalid token' }),
    ApiNotFoundResponse({ description: 'INGESTION_TOKEN is not set' }),
  );
