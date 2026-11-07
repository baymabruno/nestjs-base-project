import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from '../config/env.validation.js';

// longest wait for the website to answer
const TIMEOUT_MS = 10_000;

/** cleared; disabled: no SITE_URL or INGESTION_TOKEN; failed: see the log */
export type SiteCacheResult = 'cleared' | 'disabled' | 'failed';

/**
 * Clears the cache of the website (web/src/app/api/revalidate), so it shows
 * the statistics just calculated. Without SITE_URL or INGESTION_TOKEN it does
 * nothing.
 */
@Injectable()
export class SiteCacheService {
  private readonly logger = new Logger(SiteCacheService.name);
  private readonly siteUrl?: string;
  private readonly token?: string;

  constructor(config: ConfigService<Env, true>) {
    this.siteUrl = config.get('SITE_URL', { infer: true });
    this.token = config.get('INGESTION_TOKEN', { infer: true });
  }

  /** A failure only logs: the collection goes on, and the cache expires */
  async clear(): Promise<SiteCacheResult> {
    if (!this.siteUrl || !this.token) return 'disabled';
    try {
      const response = await fetch(new URL('/api/revalidate', this.siteUrl), {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.token}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`answered ${response.status}`);
      this.logger.log('Website cache cleared');
      return 'cleared';
    } catch (error) {
      this.logger.warn(
        `Website cache not cleared: ${(error as Error).message}`,
      );
      return 'failed';
    }
  }
}
