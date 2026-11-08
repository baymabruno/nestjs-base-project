import { ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  fakeGameTools,
  fakeSymgg,
  found,
  m433,
  profile,
} from '../../../test/support/battlefield6-fakes.js';
import {
  createTestPrisma,
  resetDatabase,
} from '../../../test/support/database.js';
import { Env } from '../../config/env.validation.js';
import { JobStateService } from '../../ingestion/job-state.service.js';
import { SiteCacheService } from '../../ingestion/site-cache.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { GameToolsClient } from '../gametools/gametools.client.js';
import { MetaAggregationService } from '../stats/meta-aggregation.service.js';
import { SymggClient } from '../symgg/symgg.client.js';
import { BF6_LOCK, Battlefield6RunService } from './collection-run.service.js';
import { DiscoveryService } from './discovery.service.js';
import { PlayersService } from './players.service.js';
import { SeasonsService } from './seasons.service.js';
import { WeaponSpecsService } from './weapon-specs.service.js';

const now = new Date('2026-11-07T12:00:00Z');

const settings = {
  BF6_MAX_SECONDS: 240,
  BF6_PLAYERS_PER_RUN: 100,
  BF6_SEED_NAMES_PER_RUN: 10,
  BF6_DISCOVER_SERVER_OWNERS: true,
  BF6_DICTIONARY_SCAN: true,
  BF6_REFRESH_HOURS: 24,
  BF6_META_MIN_PLAYERS: 1,
  BF6_META_MIN_MINUTES: 1,
};

describe('Battlefield6RunService', () => {
  let prisma: PrismaService;
  let jobs: JobStateService;
  const clear = vi.fn();

  beforeAll(() => {
    prisma = createTestPrisma();
    jobs = new JobStateService(prisma);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    clear.mockReset().mockResolvedValue('disabled');
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const createRun = ({
    gameTools = fakeGameTools(),
    symgg = fakeSymgg(),
    env = {},
  }: {
    gameTools?: GameToolsClient;
    symgg?: SymggClient;
    env?: Partial<typeof settings>;
  } = {}) => {
    const config = new ConfigService({
      ...settings,
      ...env,
    }) as ConfigService<Env, true>;
    const players = new PlayersService(prisma, gameTools, config);
    return new Battlefield6RunService(
      new WeaponSpecsService(prisma, symgg),
      new SeasonsService(prisma, gameTools),
      players,
      new DiscoveryService(prisma, gameTools, players),
      new MetaAggregationService(prisma, config),
      jobs,
      { clear } as unknown as SiteCacheService,
      config,
    );
  };

  it('runs every step and stores the summary', async () => {
    const gameTools = fakeGameTools({
      owners: [{ personaId: 1n, platform: 'ps5' }],
      profiles: [
        profile(1n, [m433({ kills: 5, timeEquipped: 300 })]),
        profile(2n),
      ],
      byName: {
        JackFrags: profile(9n, [m433({ kills: 1, timeEquipped: 60 })]),
      },
      names: { alex: [found(2n, 'alex one')] },
    });
    const runs = createRun({ gameTools });
    await runs.importPlayers(
      { ids: [], names: ['JackFrags', 'Nobody'], platform: 'pc', prefixes: [] },
      now,
    );

    const result = await runs.run({ minutes: 15 }, now);

    expect(result).toMatchObject({
      ok: true,
      startedAt: now.toISOString(),
      specs: 2,
      season: 'Season5',
      serverOwners: 1,
      seedNames: { lookups: 2, players: 1, notFound: ['Nobody'] },
      prefixScan: { players: 1, throttled: false },
      refresh: { active: 0, failed: 0 },
      // the totals of the checked players (the seed name had the M433)
      meta: { TOTAL: 1, DAY: 0, WEEK: 0 },
      deleted: 0,
      queues: { discovery: { NAME: 0 } },
      errors: {},
    });
    // the owner, and the player of the prefix scan when the refresh got to it
    // (they run side by side); the seed name was checked by its lookup
    expect(result.refresh!.checked).toBeGreaterThanOrEqual(1);
    const { players } = result.queues!;
    expect(players.NEW + players.DAILY).toBe(3);
    expect(players.DAILY).toBe(1 + result.refresh!.checked);
    expect(clear).toHaveBeenCalled();
    expect(await jobs.getState(BF6_LOCK)).toMatchObject({
      lockedUntil: null,
      lastResult: expect.objectContaining({ ok: true, season: 'Season5' }),
    });
  });

  it('builds the meta from the changes of the checks', async () => {
    const runs = createRun({
      gameTools: fakeGameTools({
        profiles: [profile(1n, [m433({ kills: 15, timeEquipped: 900 })])],
      }),
      env: { BF6_DICTIONARY_SCAN: false, BF6_DISCOVER_SERVER_OWNERS: false },
    });
    // checked yesterday with fewer kills
    const players = new PlayersService(
      prisma,
      fakeGameTools(),
      new ConfigService(settings) as ConfigService<Env, true>,
    );
    await players.saveCheck(
      profile(1n, [m433({ kills: 5, timeEquipped: 300 })]),
      new Date(now.getTime() - 24 * 3600 * 1000),
      { player: null },
    );
    await prisma.bf6Player.update({
      where: { id: 1n },
      data: { nextCheckAt: now },
    });

    const result = await runs.run({ minutes: 15 }, now);

    expect(result).toMatchObject({
      refresh: { checked: 1, active: 1 },
      meta: { TOTAL: 1, DAY: 1, WEEK: 1 },
      serverOwners: null,
      prefixScan: null,
    });
    expect(
      await prisma.bf6WeaponMetaSummary.findMany({ where: { window: 'DAY' } }),
    ).toEqual([expect.objectContaining({ weaponId: 'wp_ar_m433', kills: 10 })]);
  });

  it('reports a failed step and goes on', async () => {
    const gameTools = fakeGameTools({
      overrides: {
        getPastSeasons: vi.fn().mockRejectedValue(new Error('GameTools down')),
        getServers: vi.fn().mockRejectedValue(new Error('no servers')),
      },
    });
    const symgg = {
      getData: vi.fn().mockRejectedValue(new Error('Sym.gg down')),
    } as unknown as SymggClient;

    const result = await createRun({ gameTools, symgg }).run(
      { minutes: 15 },
      now,
    );

    expect(result).toMatchObject({
      ok: false,
      specs: null,
      // no season stored yet: no meta
      season: null,
      meta: null,
      serverOwners: null,
      errors: {
        specs: 'Sym.gg down',
        season: 'GameTools down',
        serverOwners: 'no servers',
      },
    });
    expect(result.refresh).not.toBeNull();
  });

  it('uses the season of the last run when the list fails', async () => {
    await createRun().run({ minutes: 15 }, now);
    const gameTools = fakeGameTools({
      overrides: {
        getPastSeasons: vi.fn().mockRejectedValue(new Error('down')),
      },
    });

    const result = await createRun({ gameTools }).run({ minutes: 15 }, now);

    expect(result).toMatchObject({ season: 'Season5', meta: { DAY: 0 } });
  });

  it('runs one collection at a time', async () => {
    await jobs.tryLock(BF6_LOCK, 60_000, now);

    await expect(createRun().run({ minutes: 15 }, now)).rejects.toThrow(
      ConflictException,
    );
  });

  it('queues the seed list: ids, names and prefixes', async () => {
    const runs = createRun();

    const result = await runs.importPlayers(
      {
        ids: [{ id: 5n, nucleusId: 50n }, { id: 6n }],
        names: ['JackFrags'],
        platform: 'psn',
        prefixes: ['ghost', 'ab'],
      },
      now,
    );

    expect(result).toEqual({ players: 2, names: 1, prefixes: 1 });
    expect(
      await prisma.bf6Player.findUniqueOrThrow({ where: { id: 5n } }),
    ).toMatchObject({
      nucleusId: 50n,
      platform: 'PSN',
      source: 'SEED',
      priorityTier: 'NEW',
      nextCheckAt: now,
    });
    expect(
      await prisma.bf6DiscoveryTask.findMany({
        orderBy: { kind: 'asc' },
        select: { kind: true, term: true, platform: true, nextAttemptAt: true },
      }),
    ).toEqual([
      { kind: 'PREFIX', term: 'ghost', platform: 'PC', nextAttemptAt: now },
      { kind: 'NAME', term: 'JackFrags', platform: 'PSN', nextAttemptAt: now },
    ]);
  });
});
