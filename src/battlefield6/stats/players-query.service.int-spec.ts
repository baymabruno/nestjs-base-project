import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  elr40,
  fakeGameTools,
  m433,
  profile,
} from '../../../test/support/battlefield6-fakes.js';
import {
  createTestPrisma,
  resetDatabase,
} from '../../../test/support/database.js';
import { Env } from '../../config/env.validation.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  GameToolsClient,
  GameToolsRateLimitError,
  GameToolsUnavailableError,
} from '../gametools/gametools.client.js';
import { DiscoveryService } from '../collection/discovery.service.js';
import { PlayersService } from '../collection/players.service.js';
import { PlayersQueryService } from './players-query.service.js';

const now = new Date('2026-11-07T12:00:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS);

describe('PlayersQueryService', () => {
  let prisma: PrismaService;

  beforeAll(() => {
    prisma = createTestPrisma();
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const services = (gameTools: GameToolsClient = fakeGameTools()) => {
    const players = new PlayersService(
      prisma,
      gameTools,
      new ConfigService({ BF6_REFRESH_HOURS: 24 }) as ConfigService<Env, true>,
    );
    const discovery = new DiscoveryService(prisma, gameTools, players);
    return {
      players,
      query: new PlayersQueryService(prisma, players, discovery),
    };
  };

  describe('search', () => {
    it('puts a player found in the sample, as a search', async () => {
      const jack = profile(9n, [m433({ kills: 3, timeEquipped: 60 })], {
        userName: 'JackFrags',
      });
      const { query } = services(
        fakeGameTools({ byName: { JackFrags: jack } }),
      );

      expect(
        await query.search({ name: 'JackFrags', platform: 'pc' }, now),
      ).toEqual({
        id: '9',
        name: 'JackFrags',
        platform: 'PC',
        tier: 'DAILY',
        lastCheckedAt: now.toISOString(),
        lastActiveAt: null,
      });
      expect(
        await prisma.bf6Player.findUniqueOrThrow({ where: { id: 9n } }),
      ).toMatchObject({ source: 'SEARCH' });
    });

    it('keeps the name searched when GameTools does not return it', async () => {
      const { query } = services(
        fakeGameTools({ byName: { jack: profile(9n) } }),
      );

      expect(
        (await query.search({ name: 'jack', platform: 'psn' }, now)).name,
      ).toBe('jack');
    });

    it('answers 404 when no player has the name', async () => {
      await expect(
        services().query.search({ name: 'Nobody', platform: 'pc' }, now),
      ).rejects.toThrow(NotFoundException);
      expect(await prisma.bf6Player.count()).toBe(0);
      // a name that does not exist is not queued either
      expect(await prisma.bf6DiscoveryTask.count()).toBe(0);
    });

    it.each([
      ['refuses', new GameToolsRateLimitError()],
      ['fails', new GameToolsUnavailableError('down')],
    ])(
      'queues the name when GameTools %s: the next collection looks it up',
      async (_case, failure) => {
        const { query } = services(
          fakeGameTools({
            overrides: { findPlayer: vi.fn().mockRejectedValue(failure) },
          }),
        );

        await expect(
          query.search({ name: 'JackFrags', platform: 'psn' }, now),
        ).rejects.toThrow(ServiceUnavailableException);
        expect(await prisma.bf6DiscoveryTask.findMany()).toMatchObject([
          {
            kind: 'NAME',
            term: 'JackFrags',
            platform: 'PSN',
            source: 'SEARCH',
            status: 'PENDING',
            nextAttemptAt: now,
          },
        ]);
      },
    );

    it('lets other errors through without queueing', async () => {
      const { query } = services(
        fakeGameTools({
          overrides: {
            findPlayer: vi.fn().mockRejectedValue(new Error('bug')),
          },
        }),
      );

      await expect(
        query.search({ name: 'JackFrags', platform: 'pc' }, now),
      ).rejects.toThrow('bug');
      expect(await prisma.bf6DiscoveryTask.count()).toBe(0);
    });
  });

  describe('getPlayer', () => {
    it('gives the weapons of the last 7 days and the totals', async () => {
      const { players, query } = services();
      const check = async (
        days: number,
        weapons: Parameters<typeof profile>[1],
      ) => {
        const stored = await prisma.bf6Player.findUnique({ where: { id: 1n } });
        await players.saveCheck(
          profile(1n, weapons, { userName: 'One' }),
          daysAgo(days),
          {
            player: stored,
          },
        );
      };
      await check(10, [
        m433({ kills: 10, timeEquipped: 600 }),
        elr40({ kills: 1, timeEquipped: 60 }),
      ]);
      // 9 days ago: out of the 7 days
      await check(9, [
        m433({ kills: 20, timeEquipped: 1200 }),
        elr40({ kills: 1, timeEquipped: 60 }),
      ]);
      await check(2, [
        m433({
          kills: 26,
          headshotKills: 3,
          shotsFired: 100,
          shotsHit: 25,
          timeEquipped: 1800,
        }),
        elr40({ kills: 9, timeEquipped: 2460 }),
      ]);

      const result = await query.getPlayer(1n, now);

      expect(result.player).toMatchObject({
        id: '1',
        name: 'One',
        tier: 'DAILY',
        lastActiveAt: daysAgo(2).toISOString(),
      });
      expect(result.recent).toEqual([
        {
          id: 'wp_snp_cdx40',
          slug: 'elr-40',
          name: 'ELR-40',
          type: 'Rifles',
          image: 'https://cdn.test/wp_snp_cdx40.webp',
          minutes: 40,
          kills: 8,
          kpm: 0.2,
          accuracy: null,
          headshotRate: 0,
        },
        expect.objectContaining({
          id: 'wp_ar_m433',
          minutes: 10,
          kills: 6,
          kpm: 0.6,
          accuracy: 0.25,
          headshotRate: 0.5,
        }),
      ]);
      expect(result.total.map((weapon) => [weapon.id, weapon.kills])).toEqual([
        ['wp_snp_cdx40', 9],
        ['wp_ar_m433', 26],
      ]);
    });

    it('has no totals for a monthly player', async () => {
      await prisma.bf6Player.create({
        data: {
          id: 1n,
          platform: 'PC',
          source: 'SEED',
          priorityTier: 'MONTHLY',
          lastCheckedAt: daysAgo(1),
        },
      });

      expect(await services().query.getPlayer(1n, now)).toMatchObject({
        player: { tier: 'MONTHLY' },
        recent: [],
        total: [],
      });
    });

    it('answers 404 for a player out of the sample', async () => {
      await expect(services().query.getPlayer(1n, now)).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
