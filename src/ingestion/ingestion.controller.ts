import {
  Controller,
  Get,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IngestionAuth } from './ingestion-auth.decorator.js';
import {
  siteCacheClearSchema,
  type SiteCacheClear,
} from './ingestion.schemas.js';
import { SiteCacheService } from './site-cache.service.js';

// what the collections of every game share: the cache of the website
@ApiTags('Ingestion')
@Controller('/ingestion')
@IngestionAuth()
export class IngestionController {
  constructor(private readonly siteCache: SiteCacheService) {}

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
}
