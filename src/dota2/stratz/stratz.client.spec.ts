import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import axios, { InternalAxiosRequestConfig } from 'axios';
import { Env } from '../../config/env.validation.js';
import { StratzClient, StratzError, stratzWeek } from './stratz.client.js';

// 2026-10-10, as STRATZ gives the days (unix seconds)
const DAY = Date.UTC(2026, 9, 10) / 1000;

describe('StratzClient', () => {
  let request: InternalAxiosRequestConfig | undefined;
  let answer: unknown;

  const createClient = (token?: string) => {
    const instance = axios.create({
      adapter: async (config) => {
        request = config;
        return {
          data: answer,
          status: 200,
          statusText: '',
          headers: {},
          config,
        };
      },
    });
    return new StratzClient(
      new HttpService(instance),
      new ConfigService({
        STRATZ_API_URL: 'https://stratz.test/graphql',
        STRATZ_API_TOKEN: token,
      }) as ConfigService<Env, true>,
    );
  };

  beforeEach(() => {
    request = undefined;
    answer = {
      data: {
        heroStats: {
          p1_IMMORTAL: [{ day: DAY, heroId: 8, winCount: 60, matchCount: 100 }],
          p5_IMMORTAL: [{ day: DAY, heroId: 31, winCount: 5, matchCount: 9 }],
        },
      },
    };
  });

  it('is configured only with a token', () => {
    expect(createClient().isConfigured).toBe(false);
    expect(createClient('token').isConfigured).toBe(true);
  });

  it('requests every position, Immortal only, in one query', async () => {
    await createClient('token').getHeroPositionDays(15);

    expect(request?.url).toBe('https://stratz.test/graphql');
    expect(request?.headers.Authorization).toBe('Bearer token');
    expect(request?.headers['User-Agent']).toBe('STRATZ_API');
    const { query } = JSON.parse(request?.data as string);
    expect(query.match(/winDay\(/g)).toHaveLength(5);
    expect(query).not.toContain('DIVINE');
    expect(query).toContain(
      'p3_IMMORTAL: winDay(take: 15, positionIds: [POSITION_3], bracketIds: [IMMORTAL], gameModeIds: [ALL_PICK_RANKED], groupBy: HERO_ID)',
    );
  });

  it('returns the rows with the position and the rank', async () => {
    const rows = await createClient('token').getHeroPositionDays(15);

    expect(rows).toEqual([
      {
        day: new Date('2026-10-10T00:00:00Z'),
        position: 1,
        rankBracket: 8,
        heroId: 8,
        matches: 100,
        wins: 60,
      },
      {
        day: new Date('2026-10-10T00:00:00Z'),
        position: 5,
        rankBracket: 8,
        heroId: 31,
        matches: 9,
        wins: 5,
      },
    ]);
  });

  it('reports the GraphQL errors', async () => {
    answer = { data: null, errors: [{ message: 'Bad field' }] };

    await expect(createClient('token').getHeroPositionDays(15)).rejects.toThrow(
      new StratzError('Bad field'),
    );
  });

  it('rejects an empty answer', async () => {
    answer = {};

    await expect(createClient('token').getHeroPositionDays(15)).rejects.toThrow(
      'Empty answer',
    );
  });

  describe('getHeroTalents', () => {
    it('requests the heroes in batches of 50', async () => {
      const queries: string[] = [];
      const instance = axios.create({
        adapter: async (config) => {
          const { query } = JSON.parse(config.data as string);
          queries.push(query);
          const aliases = [...query.matchAll(/(h\d+p\d+): talent/g)].map(
            (match) => match[1],
          );
          const heroStats = Object.fromEntries(
            aliases.map((alias) => [
              alias,
              // an unknown hero comes as null
              alias === 'h24p0'
                ? null
                : [{ abilityId: 6000, matchCount: 10, winCount: 4 }],
            ]),
          );
          return {
            data: { data: { heroStats } },
            status: 200,
            statusText: '',
            headers: {},
            config,
          };
        },
      });
      const client = new StratzClient(
        new HttpService(instance),
        new ConfigService({
          STRATZ_API_URL: 'https://stratz.test/graphql',
          STRATZ_API_TOKEN: 'token',
        }) as ConfigService<Env, true>,
      );

      const heroIds = Array.from({ length: 60 }, (_, index) => index + 1);
      const rows = await client.getHeroTalents(heroIds);

      expect(queries).toHaveLength(2);
      expect(queries[0]).toContain(
        'h1p0: talent(heroId: 1, bracketBasicIds: [DIVINE_IMMORTAL])',
      );
      expect(rows).toHaveLength(59);
      expect(rows[0]).toEqual({
        heroId: 1,
        position: 0,
        abilityId: 6000,
        matches: 10,
        wins: 4,
      });
    });
  });

  describe('getAbilityNames', () => {
    it('returns the English names with the values filled in', async () => {
      answer = {
        data: {
          constants: {
            abilities: [
              { id: 966, language: { displayName: '+200 Mana Void Radius' } },
              { id: 5003, language: { displayName: null } },
              { id: 5004, language: null },
            ],
          },
        },
      };

      const names = await createClient('token').getAbilityNames();

      expect(JSON.parse(request?.data as string).query).toContain(
        'abilities(language: ENGLISH)',
      );
      expect([...names]).toEqual([[966, '+200 Mana Void Radius']]);
    });

    it('reports the GraphQL errors', async () => {
      answer = { errors: [{ message: 'No access' }] };

      await expect(createClient('token').getAbilityNames()).rejects.toThrow(
        'No access',
      );
    });
  });

  describe('latestWeek', () => {
    // Sunday 22/11/2026: the current week started on Thursday 19/11
    const now = new Date('2026-11-22T15:00:00Z');
    const week = (iso: string) => Date.parse(iso) / 1000;

    it('starts the weeks on Thursday, 00:00 UTC', () => {
      expect(stratzWeek(now)).toBe(week('2026-11-19T00:00:00Z'));
      expect(stratzWeek(new Date('2026-11-19T00:00:00Z'))).toBe(
        week('2026-11-19T00:00:00Z'),
      );
      expect(stratzWeek(new Date('2026-11-18T23:59:00Z'))).toBe(
        week('2026-11-12T00:00:00Z'),
      );
    });

    it('picks the latest week with half of the rows of the fullest', async () => {
      const w19 = week('2026-11-19T00:00:00Z');
      const w12 = week('2026-11-12T00:00:00Z');
      const w05 = week('2026-11-05T00:00:00Z');
      const items = (count: number) =>
        Array.from({ length: count }, (_, itemId) => ({ itemId }));
      answer = {
        data: {
          heroStats: {
            // 19/11, still filling up: 1 row; 12/11: 5 of 8; 05/11: 8
            [`w${w19}h1`]: items(1),
            [`w${w12}h1`]: items(3),
            [`w${w12}h2`]: items(2),
            [`w${w05}h1`]: items(4),
            [`w${w05}h2`]: items(4),
          },
        },
      };

      expect(await createClient('token').latestWeek([1, 2], 'items', now)).toBe(
        w12,
      );
      // the 4 weeks in one request, with the week in each field
      const { query } = JSON.parse(request?.data as string);
      expect(query.match(/itemStartingPurchase\(/g)).toHaveLength(8);
      expect(query).toContain(`week: ${w05}`);
    });

    it('skips a week with far fewer rows than the fullest', async () => {
      const w19 = week('2026-11-19T00:00:00Z');
      const w05 = week('2026-11-05T00:00:00Z');
      answer = {
        data: {
          heroStats: {
            [`w${w19}h1`]: [{ heroId2: 2 }],
            [`w${w05}h1`]: Array.from({ length: 10 }, (_, i) => ({
              heroId2: i + 2,
            })),
          },
        },
      };

      expect(await createClient('token').latestWeek([1], 'lanes', now)).toBe(
        w05,
      );
    });

    it('is undefined when no week has data', async () => {
      answer = { data: { heroStats: {} } };

      expect(
        await createClient('token').latestWeek([1], 'lanes', now),
      ).toBeUndefined();
      const { query } = JSON.parse(request?.data as string);
      expect(query).toContain('laneOutcome(');
    });
  });

  describe('getLaneOutcomes', () => {
    it('requests the lanes against the opponents or with the partners', async () => {
      answer = {
        data: {
          heroStats: {
            h1p1: [
              {
                heroId2: 2,
                matchCount: 40,
                stompWinCount: 3,
                winCount: 12,
                drawCount: 10,
                lossCount: 11,
                stompLossCount: 4,
                matchWinCount: 22,
              },
            ],
            h1p2: null,
          },
        },
      };

      const rows = await createClient('token').getLaneOutcomes([1], true);

      const { query } = JSON.parse(request?.data as string);
      expect(query).toContain(
        'h1p3: laneOutcome(heroId: 1, bracketBasicIds: [DIVINE_IMMORTAL], positionIds: [POSITION_3], isWith: true)',
      );
      expect(rows).toEqual([
        {
          heroId: 1,
          position: 1,
          heroId2: 2,
          matches: 40,
          stompWins: 3,
          wins: 12,
          draws: 10,
          losses: 11,
          stompLosses: 4,
          matchWins: 22,
        },
      ]);
    });
  });

  describe('items by role', () => {
    it('returns the first purchases in buckets of 5 minutes', async () => {
      answer = {
        data: {
          heroStats: {
            h1p1: [
              { itemId: 145, time: 10, matchCount: 100, winCount: 50 },
              { itemId: 145, time: 13, matchCount: 300, winCount: 160 },
              { itemId: 145, time: 15, matchCount: 20, winCount: 10 },
              // fewer than 10 matches in the role: left out
              { itemId: 1, time: 20, matchCount: 9, winCount: 9 },
            ],
            h1p2: null,
          },
        },
      };

      const rows = await createClient('token').getRoleItemTimings([1]);

      const { query } = JSON.parse(request?.data as string);
      expect(query).toContain(
        'h1p5: itemFullPurchase(heroId: 1, bracketBasicIds: [DIVINE_IMMORTAL], positionIds: [POSITION_5], matchLimit: 0)',
      );
      expect(rows).toEqual([
        // (10 x 100 + 13 x 300) / 400 = 12.25
        {
          heroId: 1,
          position: 1,
          itemId: 145,
          minute: 12,
          matches: 400,
          wins: 210,
        },
        {
          heroId: 1,
          position: 1,
          itemId: 145,
          minute: 15,
          matches: 20,
          wins: 10,
        },
      ]);
    });

    it('returns the boots at the average minute of the purchase', async () => {
      answer = {
        data: {
          heroStats: {
            h1p5: [
              // the sum of the seconds: 722 on average
              { itemId: 180, time: 722 * 50, matchCount: 50, winCount: 26 },
              { itemId: 50, time: 600, matchCount: 2, winCount: 0 },
            ],
          },
        },
      };

      const rows = await createClient('token').getRoleBootTimings([1]);

      const { query } = JSON.parse(request?.data as string);
      expect(query).toContain(
        'h1p1: itemBootPurchase(heroId: 1, bracketBasicIds: [DIVINE_IMMORTAL], positionIds: [POSITION_1])',
      );
      expect(rows).toEqual([
        {
          heroId: 1,
          position: 5,
          itemId: 180,
          minute: 12,
          matches: 50,
          wins: 26,
        },
      ]);
    });

    it('keeps only the first starting item bought, not given', async () => {
      answer = {
        data: {
          heroStats: {
            h1p4: [
              {
                itemId: 44,
                instance: 0,
                wasGiven: false,
                matchCount: 900,
                winCount: 470,
              },
              {
                itemId: 44,
                instance: 1,
                wasGiven: false,
                matchCount: 300,
                winCount: 150,
              },
              {
                itemId: 218,
                instance: 0,
                wasGiven: true,
                matchCount: 200,
                winCount: 90,
              },
            ],
          },
        },
      };

      const rows = await createClient('token').getRoleStartingItems([1]);

      expect(rows).toEqual([
        { heroId: 1, position: 4, itemId: 44, matches: 900, wins: 470 },
      ]);
    });
  });
});
