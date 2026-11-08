import { ConfigService } from '@nestjs/config';
import {
  fakeGameTools,
  found,
  m433,
  profile,
} from '../../../test/support/battlefield6-fakes.js';
import {
  createTestPrisma,
  resetDatabase,
} from '../../../test/support/database.js';
import { Env } from '../../config/env.validation.js';
import { Bf6Platform, Bf6PlayerSource } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  GameToolsClient,
  GameToolsRateLimitError,
  NameSearchRateLimitError,
} from '../gametools/gametools.client.js';
import { DICTIONARY } from './dictionary.js';
import { DiscoveryService } from './discovery.service.js';
import { PlayersService } from './players.service.js';

const now = new Date('2026-11-07T12:00:00Z');
const MINUTE_MS = 60 * 1000;
const later = () => Date.now() + 60_000;

describe('DiscoveryService', () => {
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

  const service = (gameTools: GameToolsClient = fakeGameTools()) =>
    new DiscoveryService(
      prisma,
      gameTools,
      new PlayersService(
        prisma,
        gameTools,
        new ConfigService({ BF6_REFRESH_HOURS: 24 }) as ConfigService<
          Env,
          true
        >,
      ),
    );

  const task = (term: string) =>
    prisma.bf6DiscoveryTask.findFirstOrThrow({ where: { term } });

  describe('sweepServerOwners', () => {
    it('queues the owners once, with their platform', async () => {
      const gameTools = fakeGameTools({
        owners: [
          { personaId: 1n, nucleusId: 10n, platform: 'steam' },
          { personaId: 2n, platform: 'ps5' },
          { personaId: 3n, platform: 'xboxseries' },
          // the same owner of two servers
          { personaId: 1n, nucleusId: 10n, platform: 'steam' },
        ],
      });

      expect(await service(gameTools).sweepServerOwners(now)).toBe(3);

      const players = await prisma.bf6Player.findMany({
        orderBy: { id: 'asc' },
      });
      expect(
        players.map(({ id, platform, source, priorityTier, nextCheckAt }) => ({
          id,
          platform,
          source,
          priorityTier,
          nextCheckAt,
        })),
      ).toEqual([
        {
          id: 1n,
          platform: 'PC',
          source: 'SERVER_OWNER',
          priorityTier: 'NEW',
          nextCheckAt: now,
        },
        {
          id: 2n,
          platform: 'PSN',
          source: 'SERVER_OWNER',
          priorityTier: 'NEW',
          nextCheckAt: now,
        },
        {
          id: 3n,
          platform: 'XBOX',
          source: 'SERVER_OWNER',
          priorityTier: 'NEW',
          nextCheckAt: now,
        },
      ]);
      expect(await service(gameTools).sweepServerOwners(now)).toBe(0);
    });
  });

  describe('addPrefixes and addNames', () => {
    it('queues the terms of 4 to 12 letters once, due at the given time', async () => {
      const discovery = service();

      expect(
        await discovery.addPrefixes(
          ['Jack', 'jack', 'abc', '   ab', 'x'.repeat(13), 'ghost'],
          now,
        ),
      ).toBe(2);
      expect(await discovery.addPrefixes(['ghost'], now)).toBe(0);
      expect(await task('jack')).toMatchObject({
        kind: 'PREFIX',
        source: 'DICTIONARY',
        status: 'PENDING',
        nextAttemptAt: now,
      });

      expect(
        await discovery.addNames(['JackFrags'], Bf6Platform.PSN, now),
      ).toBe(1);
      expect(await discovery.addNames([], Bf6Platform.PC)).toBe(0);
      expect(await task('JackFrags')).toMatchObject({
        kind: 'NAME',
        platform: 'PSN',
        source: 'SEED',
      });
    });
  });

  describe('scanPrefixes', () => {
    it('starts from the dictionary and queues the names found as players', async () => {
      const gameTools = fakeGameTools({
        names: {
          [DICTIONARY[0]]: [
            found(1n, `${DICTIONARY[0]} one`),
            found(2n, `${DICTIONARY[0]}2`, 'psn'),
          ],
        },
      });
      // the other terms find nobody: the whole dictionary is searched
      const result = await service(gameTools).scanPrefixes(later(), now);

      expect(result.tasks).toBe(DICTIONARY.length);
      expect(result.players).toBe(2);
      expect(result.throttled).toBe(false);
      expect(
        await prisma.bf6DiscoveryTask.count({ where: { kind: 'PREFIX' } }),
      ).toBe(DICTIONARY.length);
      expect(await task(DICTIONARY[0])).toMatchObject({
        status: 'DONE',
        found: 2,
      });
      expect(
        await prisma.bf6Player.findMany({ orderBy: { id: 'asc' } }),
      ).toEqual([
        expect.objectContaining({
          id: 1n,
          name: `${DICTIONARY[0]} one`,
          platform: 'PC',
          source: 'DICTIONARY',
          priorityTier: 'NEW',
        }),
        expect.objectContaining({
          id: 2n,
          platform: 'PSN',
          source: 'DICTIONARY',
        }),
      ]);
    });

    it('opens a full page into the 36 longer terms', async () => {
      const discovery = service(
        fakeGameTools({
          names: {
            jack: Array.from({ length: 10 }, (_, index) =>
              found(BigInt(index + 1), `jack${index}`),
            ),
          },
        }),
      );
      await discovery.addPrefixes(['jack'], now);

      const result = await discovery.scanPrefixes(later(), now);

      expect(result.players).toBe(10);
      expect(await task('jack')).toMatchObject({ status: 'DONE', found: 10 });
      expect(await task('jacka')).toMatchObject({ status: 'DONE' });
      const children = await prisma.bf6DiscoveryTask.count({
        where: { term: { startsWith: 'jack' }, NOT: { term: 'jack' } },
      });
      expect(children).toBe(36);
    });

    it('does not open a page that was not full, nor terms of 12 letters', async () => {
      const page = Array.from({ length: 10 }, (_, index) =>
        found(BigInt(index + 1), `n${index}`),
      );
      const discovery = service(
        fakeGameTools({
          names: { jackjackjack: page, ghost: page.slice(0, 9) },
        }),
      );
      await discovery.addPrefixes(['jackjackjack', 'ghost'], now);

      await discovery.scanPrefixes(later(), now);

      expect(await prisma.bf6DiscoveryTask.count()).toBe(2);
    });

    it('stops when EA refuses, the task still pending', async () => {
      const gameTools = fakeGameTools({
        overrides: {
          searchNames: vi
            .fn()
            .mockRejectedValue(new NameSearchRateLimitError()),
        },
      });
      const discovery = service(gameTools);
      await discovery.addPrefixes(['jack', 'ghost'], now);

      const result = await discovery.scanPrefixes(later(), now);

      expect(result).toEqual({ tasks: 0, players: 0, throttled: true });
      expect(gameTools.searchNames).toHaveBeenCalledTimes(1);
      expect(await task('jack')).toMatchObject({
        status: 'PENDING',
        attempts: 0,
      });
    });

    it('stops without waiting when no search slot fits the deadline', async () => {
      const gameTools = fakeGameTools({
        overrides: { searchNames: vi.fn().mockResolvedValue(null) },
      });
      const discovery = service(gameTools);
      await discovery.addPrefixes(['jack', 'ghost'], now);

      const result = await discovery.scanPrefixes(later(), now);

      expect(result).toEqual({ tasks: 0, players: 0, throttled: false });
      expect(gameTools.searchNames).toHaveBeenCalledTimes(1);
      expect(gameTools.searchNames).toHaveBeenCalledWith(
        'jack',
        expect.any(Date),
      );
      expect(await task('jack')).toMatchObject({
        status: 'PENDING',
        attempts: 0,
      });
    });

    it('retries a failed search later, giving up after 5 tries', async () => {
      const gameTools = fakeGameTools({
        overrides: { searchNames: vi.fn().mockRejectedValue(new Error('bad')) },
      });
      const discovery = service(gameTools);
      await discovery.addPrefixes(['jack'], now);

      await discovery.scanPrefixes(later(), now);
      const first = await task('jack');
      expect(first).toMatchObject({
        status: 'PENDING',
        attempts: 1,
        lastError: 'bad',
      });
      expect(first.nextAttemptAt.getTime() - now.getTime()).toBe(5 * MINUTE_MS);

      for (let attempt = 2; attempt <= 5; attempt++) {
        await prisma.bf6DiscoveryTask.updateMany({
          data: { nextAttemptAt: now },
        });
        await discovery.scanPrefixes(later(), now);
      }
      expect(await task('jack')).toMatchObject({
        status: 'FAILED',
        attempts: 5,
      });
    });

    it('stops when GameTools keeps refusing', async () => {
      const gameTools = fakeGameTools({
        overrides: {
          searchNames: vi.fn().mockRejectedValue(new GameToolsRateLimitError()),
        },
      });
      const discovery = service(gameTools);
      await discovery.addPrefixes(['jack', 'ghost'], now);

      await discovery.scanPrefixes(later(), now);

      expect(gameTools.searchNames).toHaveBeenCalledTimes(1);
      expect(await task('jack')).toMatchObject({ attempts: 1 });
    });
  });

  describe('lookUpNames', () => {
    it('adds a queued search with its source', async () => {
      const gameTools = fakeGameTools({ byName: { JackFrags: profile(9n) } });
      const discovery = service(gameTools);
      await discovery.addNames(
        ['JackFrags'],
        Bf6Platform.PC,
        now,
        Bf6PlayerSource.SEARCH,
      );

      await discovery.lookUpNames({ limit: 10, deadline: later() }, now);

      expect(
        await prisma.bf6Player.findUniqueOrThrow({ where: { id: 9n } }),
      ).toMatchObject({ source: 'SEARCH' });
    });

    it('looks up the names: the found enter the sample with a check', async () => {
      const jack = profile(9n, [m433({ kills: 3, timeEquipped: 60 })], {
        userName: 'JackFrags',
      });
      const gameTools = fakeGameTools({ byName: { JackFrags: jack } });
      const discovery = service(gameTools);
      await discovery.addNames(
        ['JackFrags', 'Nobody', 'Later'],
        Bf6Platform.PSN,
        now,
      );

      const result = await discovery.lookUpNames(
        { limit: 2, deadline: later() },
        now,
      );

      expect(result).toEqual({
        tasks: 2,
        players: 1,
        throttled: false,
        notFound: ['Nobody'],
      });
      expect(gameTools.findPlayer).toHaveBeenCalledWith('JackFrags', 'psn');
      expect(
        await prisma.bf6Player.findUniqueOrThrow({ where: { id: 9n } }),
      ).toMatchObject({ source: 'SEED', platform: 'PSN', lastCheckedAt: now });
      expect(await task('Later')).toMatchObject({ status: 'PENDING' });
      expect(await discovery.pending()).toEqual({ PREFIX: 0, NAME: 1 });
    });

    it('stops when GameTools keeps refusing', async () => {
      const gameTools = fakeGameTools({
        overrides: {
          findPlayer: vi.fn().mockRejectedValue(new GameToolsRateLimitError()),
        },
      });
      const discovery = service(gameTools);
      await discovery.addNames(['One', 'Two'], Bf6Platform.PC, now);

      const result = await discovery.lookUpNames(
        { limit: 5, deadline: later() },
        now,
      );

      expect(result).toMatchObject({ tasks: 0, throttled: true });
      expect(gameTools.findPlayer).toHaveBeenCalledTimes(1);
    });
  });
});
