import { HttpService } from '@nestjs/axios';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isAxiosError } from 'axios';
import { z } from 'zod';
import { Env } from '../../config/env.validation.js';
import {
  nameSearchSchema,
  pastSeasonsSchema,
  playerProfileSchema,
  serversSchema,
  type PlayerProfile,
} from './gametools.schemas.js';
import { RateLimiterService } from './rate-limiter.service.js';

/** GameTools kept refusing (429) after every retry: stop for now */
export class GameToolsRateLimitError extends Error {
  constructor() {
    super('GameTools rate limit reached');
  }
}

/** GameTools kept failing (5xx, timeouts) after every retry */
export class GameToolsUnavailableError extends Error {}

/**
 * EA refused the name search (it throttles the searches of every GameTools
 * user together): the search waits BF6_SEARCH_COOLDOWN_MS, the rest goes on
 */
export class NameSearchRateLimitError extends Error {
  constructor() {
    super('EA name search rate limit reached');
  }
}

/** Platforms of the name lookup: the EA name on PC, the console names */
export const PLATFORMS = ['pc', 'psn', 'xboxseries'] as const;
export type Platform = (typeof PLATFORMS)[number];

// the limiters shared by every process (RateLimiterService)
export const GAMETOOLS_LIMITER = 'gametools';
// the name search goes through EA, which throttles it far more
export const SEARCH_LIMITER = 'ea-search';
// names a search answers at most: a full page has longer names behind it
export const SEARCH_PAGE_SIZE = 10;
// shorter terms answer nothing
export const MIN_SEARCH_TERM = 4;

// tries of a request: the first and 3 retries
const ATTEMPTS = 4;
const BASE_BACKOFF_MS = 2_000;
const MAX_BACKOFF_MS = 60_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Retry after: 2 s, 4 s, 8 s... up to a minute, with up to 30% of jitter */
export const backoffMs = (attempt: number, random = Math.random) => {
  const base = Math.min(BASE_BACKOFF_MS * 2 ** attempt, MAX_BACKOFF_MS);
  return Math.round(base * (1 + 0.3 * random()));
};

type Failure = 'rate-limit' | 'transient' | 'not-found' | 'fatal';

/** What a failed request means, and the wait the API asked for (429) */
function classify(error: unknown): { kind: Failure; retryAfterMs?: number } {
  if (error instanceof EaRateLimit) return { kind: 'rate-limit' };
  if (error instanceof EmptyAnswer || error instanceof SyntaxError) {
    return { kind: 'transient' };
  }
  if (!isAxiosError(error)) return { kind: 'fatal' };
  const status = error.response?.status;
  if (status === undefined) return { kind: 'transient' }; // timeout, reset
  if (status === 404) return { kind: 'not-found' };
  if (status === 429) {
    const seconds = Number(error.response?.headers['retry-after']);
    return {
      kind: 'rate-limit',
      retryAfterMs: Number.isFinite(seconds) ? seconds * 1000 : undefined,
    };
  }
  if (status >= 500) return { kind: 'transient' };
  return { kind: 'fatal' };
}

// GameTools answers 200 with {"errors": ["Received a 429 from EA"]}
class EaRateLimit extends Error {}
// and, at times, 200 with an empty body
class EmptyAnswer extends Error {}

/**
 * GameTools Network API client (Battlefield 6). Every request takes a slot
 * of the limiter shared by all the processes (GAMETOOLS_REQUEST_INTERVAL_MS
 * apart), and the name search one of its own (BF6_SEARCH_INTERVAL_MS). A
 * 429, a 5xx, a timeout or an empty answer is retried with exponential
 * backoff; a 429 also pushes the slots of every process. The responses are
 * validated, so a change in the API fails here instead of storing wrong data.
 */
@Injectable()
export class GameToolsClient {
  private readonly logger = new Logger(GameToolsClient.name);
  private readonly interval: number;
  private readonly searchInterval: number;
  private readonly searchCooldown: number;

  constructor(
    private readonly http: HttpService,
    private readonly limiter: RateLimiterService,
    config: ConfigService<Env, true>,
  ) {
    this.interval = config.get('GAMETOOLS_REQUEST_INTERVAL_MS', {
      infer: true,
    });
    this.searchInterval = config.get('BF6_SEARCH_INTERVAL_MS', { infer: true });
    this.searchCooldown = config.get('BF6_SEARCH_COOLDOWN_MS', { infer: true });
  }

  /**
   * Profile of a player by the ids, with the totals since the start; null
   * when the player is not found
   */
  getProfile(playerId: bigint, nucleusId?: bigint | null) {
    return this.request('/bf6/stats/', playerProfileSchema, {
      playerid: playerId.toString(),
      nucleus_id: nucleusId?.toString(),
      platform: 'pc',
      format_values: 'false',
    });
  }

  /**
   * Profile of a player by the exact name on the platform (the EA name on
   * PC); null when no player has it
   */
  findPlayer(name: string, platform: Platform): Promise<PlayerProfile | null> {
    return this.request('/bf6/stats/', playerProfileSchema, {
      name,
      platform,
      // the name lookup of GameTools finds the players only this way
      skip_battlelog: 'false',
      format_values: 'false',
    });
  }

  /**
   * Names of the EA directory that start with the term (SEARCH_PAGE_SIZE at
   * most). A refusal of EA is not retried: the search limiter waits
   * BF6_SEARCH_COOLDOWN_MS, and NameSearchRateLimitError tells the caller.
   * Null when the next search slot starts after `latest` (the deadline of
   * the run): nothing is booked or requested.
   */
  async searchNames(term: string, latest?: Date) {
    if (
      !(await this.limiter.acquire(SEARCH_LIMITER, this.searchInterval, latest))
    ) {
      return null;
    }
    try {
      const found = await this.request(
        '/bf2042/player/',
        nameSearchSchema,
        {
          name: term,
          limit: String(SEARCH_PAGE_SIZE),
        },
        { retryRateLimit: false },
      );
      return found?.results ?? [];
    } catch (error) {
      if (!(error instanceof GameToolsRateLimitError)) throw error;
      await this.limiter.coolDown(SEARCH_LIMITER, this.searchCooldown);
      throw new NameSearchRateLimitError();
    }
  }

  async getPastSeasons() {
    return (await this.request('/bf6/pastseasons/', pastSeasonsSchema, {}))!;
  }

  async getServers() {
    return (await this.request('/bf6/servers/', serversSchema, {
      region: 'all',
      limit: '100',
    }))!;
  }

  /**
   * A request with the retries; null when the API answers "not found".
   * retryRateLimit false: a 429 of EA (the name search) fails at once,
   * without holding the slots of the other requests.
   */
  private async request<T>(
    path: string,
    schema: z.ZodType<T>,
    params: Record<string, string | undefined>,
    { retryRateLimit = true }: { retryRateLimit?: boolean } = {},
  ): Promise<T | null> {
    for (let attempt = 0; ; attempt++) {
      await this.limiter.acquire(GAMETOOLS_LIMITER, this.interval);
      try {
        const response = await this.http.axiosRef.get<unknown>(path, {
          params,
          // the body is checked here: an empty one is retried
          responseType: 'text',
          transformResponse: (data: unknown) => data,
        });
        return this.parse(response.data, schema);
      } catch (error) {
        const { kind, retryAfterMs } = classify(error);
        if (kind === 'not-found') return null;
        if (kind === 'fatal') throw error;

        if (kind === 'rate-limit' && !retryRateLimit) {
          throw new GameToolsRateLimitError();
        }
        const wait = Math.max(backoffMs(attempt), retryAfterMs ?? 0);
        if (kind === 'rate-limit') {
          // every process waits, not only this request
          await this.limiter.coolDown(GAMETOOLS_LIMITER, wait);
        }
        if (attempt + 1 >= ATTEMPTS) {
          this.logger.warn(`${path} failed ${ATTEMPTS} times (${kind})`);
          if (kind === 'rate-limit') throw new GameToolsRateLimitError();
          throw new GameToolsUnavailableError(
            `GameTools unavailable: ${(error as Error).message}`,
          );
        }
        await sleep(wait);
      }
    }
  }

  private parse<T>(body: unknown, schema: z.ZodType<T>): T {
    if (typeof body !== 'string' || body.trim() === '') {
      throw new EmptyAnswer('empty answer');
    }
    const data = JSON.parse(body) as { errors?: unknown };
    const errors = Array.isArray(data?.errors) ? data.errors.map(String) : [];
    if (errors.some((message) => message.includes('429'))) {
      throw new EaRateLimit('EA rate limit');
    }
    return schema.parse(data);
  }
}
