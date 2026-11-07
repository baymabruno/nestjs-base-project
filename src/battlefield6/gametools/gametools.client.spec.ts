import { HttpService } from '@nestjs/axios';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { ZodError } from 'zod';
import { fakeLimiter } from '../../../test/support/battlefield6-fakes.js';
import { Env } from '../../config/env.validation.js';
import {
  backoffMs,
  GAMETOOLS_LIMITER,
  GameToolsClient,
  GameToolsRateLimitError,
  GameToolsUnavailableError,
  NameSearchRateLimitError,
  SEARCH_LIMITER,
  SEARCH_PAGE_SIZE,
} from './gametools.client.js';

interface FakeResponse {
  status?: number;
  /** the body as text (the client parses it); objects are stringified */
  data?: unknown;
  headers?: Record<string, string>;
  /** no answer at all: a timeout */
  timeout?: boolean;
}

const profileBody = {
  id: '247598934',
  userId: '2306831843',
  userName: 'JackFrags',
  kills: 317,
  weapons: [
    {
      id: 'wp_ar_m433',
      name: 'M433',
      type: 'Assault Rifles',
      image: 'https://cdn.test/m433.webp',
      kills: 76,
      damage: 11162,
      headshotKills: 16,
      shotsFired: 3118,
      shotsHit: 352,
      timeEquipped: 7949,
      accuracy: 11.29,
    },
  ],
};

describe('GameToolsClient', () => {
  let requests: InternalAxiosRequestConfig[];
  let respond: (config: InternalAxiosRequestConfig) => FakeResponse;
  let limiter: ReturnType<typeof fakeLimiter>;

  const createClient = () => {
    const instance = axios.create({
      baseURL: 'https://api.test',
      adapter: async (config) => {
        requests.push(config);
        const { status = 200, data, headers = {}, timeout } = respond(config);
        if (timeout) throw new AxiosError('timeout', 'ECONNABORTED', config);
        const body =
          typeof data === 'string' || data === undefined
            ? data
            : JSON.stringify(data);
        const response = {
          data: body,
          status,
          statusText: '',
          headers,
          config,
        };
        if (status >= 400) {
          throw new AxiosError('error', undefined, config, null, response);
        }
        // the client asks for text and parses it itself
        return response;
      },
    });
    const config = new ConfigService({
      GAMETOOLS_REQUEST_INTERVAL_MS: 1000,
      BF6_SEARCH_INTERVAL_MS: 60_000,
      BF6_SEARCH_COOLDOWN_MS: 600_000,
    }) as ConfigService<Env, true>;
    return new GameToolsClient(new HttpService(instance), limiter, config);
  };

  /** Runs the request, moving the clock through every backoff */
  const settle = async <T>(promise: Promise<T>) => {
    const result = promise.then(
      (value) => ({ value }),
      (error: unknown) => ({ error }),
    );
    await vi.runAllTimersAsync();
    return result;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    requests = [];
    limiter = fakeLimiter();
    respond = () => ({ data: profileBody });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('backoffMs', () => {
    it('doubles from 2 seconds up to a minute, with up to 30% of jitter', () => {
      expect(backoffMs(0, () => 0)).toBe(2000);
      expect(backoffMs(1, () => 0)).toBe(4000);
      expect(backoffMs(2, () => 0)).toBe(8000);
      expect(backoffMs(0, () => 1)).toBe(2600);
      expect(backoffMs(10, () => 0)).toBe(60_000);
      expect(backoffMs(10, () => 1)).toBe(78_000);
    });
  });

  describe('requests', () => {
    it('requests a profile by the ids, taking a slot of the limiter', async () => {
      const client = createClient();

      const profile = await client.getProfile(247598934n, 2306831843n);

      expect(profile).toMatchObject({
        id: 247598934n,
        userId: 2306831843n,
        userName: 'JackFrags',
        kills: 317,
      });
      // extra fields are stripped
      expect(profile!.weapons[0]).not.toHaveProperty('accuracy');
      expect(requests[0].url).toBe('/bf6/stats/');
      expect(requests[0].params).toEqual({
        playerid: '247598934',
        nucleus_id: '2306831843',
        platform: 'pc',
        format_values: 'false',
      });
      expect(limiter.acquire).toHaveBeenCalledWith(GAMETOOLS_LIMITER, 1000);
    });

    it('finds a player by the name through the battlelog lookup', async () => {
      await createClient().findPlayer('JackFrags', 'psn');

      expect(requests[0].params).toEqual({
        name: 'JackFrags',
        platform: 'psn',
        skip_battlelog: 'false',
        format_values: 'false',
      });
    });

    it('lists the servers of every region', async () => {
      respond = () => ({
        data: {
          servers: [
            {
              owner: { personaId: 7, nucleusId: 70, platform: 'ps5' },
            },
            { owner: null },
          ],
        },
      });

      const { servers } = await createClient().getServers();

      expect(requests[0].params).toEqual({ region: 'all', limit: '100' });
      expect(servers[0].owner).toEqual({
        personaId: 7n,
        nucleusId: 70n,
        platform: 'ps5',
      });
      expect(servers[1].owner).toBeNull();
    });

    it('reads the past seasons', async () => {
      respond = () => ({
        data: {
          seasons: [
            {
              name: 'Season4',
              validUntil: {
                start: { seconds: '1753056000' },
                end: { seconds: '1760356740' },
              },
            },
          ],
        },
      });

      const { seasons } = await createClient().getPastSeasons();

      expect(requests[0].url).toBe('/bf6/pastseasons/');
      expect(seasons[0].validUntil.end.seconds).toBe(1760356740);
    });

    it('answers null for a player not found (404)', async () => {
      respond = () => ({ status: 404, data: { errors: ['Player not found'] } });

      expect(await createClient().getProfile(1n)).toBeNull();
      expect(requests).toHaveLength(1);
    });

    it('fails on an answer of another format, without retrying', async () => {
      respond = () => ({ data: { id: 'not a number' } });

      const result = await settle(createClient().getProfile(1n));

      expect((result as { error: unknown }).error).toBeInstanceOf(ZodError);
      expect(requests).toHaveLength(1);
    });

    it('fails on a 400 without retrying', async () => {
      respond = () => ({ status: 400, data: { errors: ['bad'] } });

      const result = await settle(createClient().getProfile(1n));

      expect((result as { error: AxiosError }).error).toBeInstanceOf(
        AxiosError,
      );
      expect(requests).toHaveLength(1);
    });
  });

  describe('retries', () => {
    it('retries a 5xx with backoff and succeeds', async () => {
      let calls = 0;
      respond = () => (++calls < 3 ? { status: 503 } : { data: profileBody });

      const result = await settle(createClient().getProfile(1n));

      expect(result).toHaveProperty('value.kills', 317);
      expect(requests).toHaveLength(3);
      // a 5xx does not hold the other processes
      expect(limiter.coolDown).not.toHaveBeenCalled();
    });

    it('retries a timeout and an empty answer', async () => {
      let calls = 0;
      respond = () => {
        calls++;
        if (calls === 1) return { timeout: true };
        if (calls === 2) return { data: '' };
        return { data: profileBody };
      };

      const result = await settle(createClient().getProfile(1n));

      expect(result).toHaveProperty('value.id', 247598934n);
      expect(requests).toHaveLength(3);
    });

    it('gives up after 4 tries of a 5xx', async () => {
      respond = () => ({ status: 502 });

      const result = await settle(createClient().getProfile(1n));

      expect((result as { error: unknown }).error).toBeInstanceOf(
        GameToolsUnavailableError,
      );
      expect(requests).toHaveLength(4);
    });

    it('backs every process off after a 429, then gives up', async () => {
      respond = () => ({ status: 429 });

      const result = await settle(createClient().getProfile(1n));

      expect((result as { error: unknown }).error).toBeInstanceOf(
        GameToolsRateLimitError,
      );
      expect(requests).toHaveLength(4);
      expect(limiter.coolDown).toHaveBeenCalledTimes(4);
      for (const [name, wait] of limiter.coolDown.mock.calls) {
        expect(name).toBe(GAMETOOLS_LIMITER);
        expect(wait).toBeGreaterThanOrEqual(2000);
      }
    });

    it('honors the Retry-After of a 429', async () => {
      let calls = 0;
      respond = () =>
        ++calls === 1
          ? { status: 429, headers: { 'retry-after': '30' } }
          : { data: profileBody };

      const result = await settle(createClient().getProfile(1n));

      expect(result).toHaveProperty('value.kills', 317);
      expect(limiter.coolDown).toHaveBeenCalledWith(GAMETOOLS_LIMITER, 30_000);
    });

    it('takes a 200 with "429 from EA" as a rate limit', async () => {
      let calls = 0;
      respond = () =>
        ++calls === 1
          ? { data: { results: [], errors: ['Received a 429 from EA'] } }
          : { data: profileBody };

      const result = await settle(createClient().getProfile(1n));

      expect(result).toHaveProperty('value.kills', 317);
      expect(limiter.coolDown).toHaveBeenCalledTimes(1);
    });
  });

  describe('searchNames', () => {
    it('searches the EA directory at the pace of its own limiter', async () => {
      respond = () => ({
        data: {
          results: [
            {
              nucleusId: 1009040408025,
              personaId: 1006618108025,
              name: 'jack 0 lantern6',
              platformId: 0,
              platform: 'pc',
            },
          ],
        },
      });

      const names = await createClient().searchNames('jack');

      expect(names).toEqual([
        {
          personaId: 1006618108025n,
          nucleusId: 1009040408025n,
          name: 'jack 0 lantern6',
          platform: 'pc',
        },
      ]);
      expect(requests[0].url).toBe('/bf2042/player/');
      expect(requests[0].params).toEqual({
        name: 'jack',
        limit: String(SEARCH_PAGE_SIZE),
      });
      expect(limiter.acquire).toHaveBeenCalledWith(
        SEARCH_LIMITER,
        60_000,
        undefined,
      );
      expect(limiter.acquire).toHaveBeenCalledWith(GAMETOOLS_LIMITER, 1000);
    });

    it('searches nothing when the next slot comes after the deadline', async () => {
      limiter.acquire.mockResolvedValueOnce(false);
      const deadline = new Date('2026-11-07T12:00:00Z');

      expect(await createClient().searchNames('jack', deadline)).toBeNull();
      expect(limiter.acquire).toHaveBeenCalledWith(
        SEARCH_LIMITER,
        60_000,
        deadline,
      );
      expect(requests).toHaveLength(0);
    });

    it('answers no names when the directory has none', async () => {
      respond = () => ({ data: { results: [] } });
      expect(await createClient().searchNames('zzzz')).toEqual([]);
    });

    it('does not retry a refusal of EA: the search waits its cooldown', async () => {
      respond = () => ({
        data: { results: [], errors: ['Received a 429 from EA'] },
      });

      const result = await settle(createClient().searchNames('jack'));

      expect((result as { error: unknown }).error).toBeInstanceOf(
        NameSearchRateLimitError,
      );
      expect(requests).toHaveLength(1);
      expect(limiter.coolDown).toHaveBeenCalledWith(SEARCH_LIMITER, 600_000);
      // the other requests are not held
      expect(limiter.coolDown).not.toHaveBeenCalledWith(
        GAMETOOLS_LIMITER,
        expect.anything(),
      );
    });

    it('lets other failures through', async () => {
      respond = () => ({ status: 400 });

      const result = await settle(createClient().searchNames('jack'));

      expect((result as { error: unknown }).error).toBeInstanceOf(AxiosError);
    });
  });
});
