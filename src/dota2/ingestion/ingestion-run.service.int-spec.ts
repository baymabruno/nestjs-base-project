import { ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createTestPrisma,
  resetDatabase,
} from '../../../test/support/database.js';
import {
  fakeOpenDota,
  fakeStratz,
  matchDetails,
  NOW,
  proMatch,
  publicMatch,
} from '../../../test/support/opendota-fakes.js';
import { Env } from '../../config/env.validation.js';
import { GameDataService } from '../game-data/game-data.service.js';
import { MatchesService } from '../matches/matches.service.js';
import { OpenDotaClient } from '../opendota/opendota.client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { StatsService } from '../stats/stats.service.js';
import { PositionStatsService } from '../stratz/position-stats.service.js';
import { LaneStatsService } from '../stratz/lane-stats.service.js';
import { RoleItemsService } from '../stratz/role-items.service.js';
import { TalentStatsService } from '../stratz/talent-stats.service.js';
import { Dota2RunService } from './ingestion-run.service.js';
import { Dota2IngestionService } from './ingestion.service.js';
import { SiteCacheService } from '../../ingestion/site-cache.service.js';
import { JobStateService } from '../../ingestion/job-state.service.js';

const now = new Date(NOW * 1000);

const config = new ConfigService({
  PUBLIC_MIN_RANK_TIER: 70,
  DETAILS_PER_MINUTE: 30,
  OPENDOTA_DAILY_RESERVE: 100,
  PUBLIC_WINDOW_HOURS: 24,
  INGESTION_MAX_SECONDS: 240,
  STRATZ_INTERVAL_HOURS: 6,
  STRATZ_DAYS: 14,
}) as ConfigService<Env, true>;

describe('Dota2RunService', () => {
  let prisma: PrismaService;
  let jobs: JobStateService;

  beforeAll(() => {
    prisma = createTestPrisma();
    jobs = new JobStateService(prisma);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const createService = (openDota: Partial<OpenDotaClient> = {}) => {
    const client = fakeOpenDota({
      remainingDailyRequests: 2000,
      getProMatches: async () => [proMatch()],
      getPublicMatches: async () => [publicMatch()],
      getMatch: async (id: number) => matchDetails(id),
      ...openDota,
    } as Partial<OpenDotaClient>);
    const gameData = new GameDataService(prisma, client);
    const ingestion = new Dota2IngestionService(
      client,
      gameData,
      new MatchesService(prisma, gameData),
      new StatsService(prisma),
      new PositionStatsService(prisma, fakeStratz()),
      new TalentStatsService(prisma, fakeStratz()),
      new RoleItemsService(prisma, fakeStratz()),
      new LaneStatsService(prisma, fakeStratz()),
      new SiteCacheService(config),
      config,
    );
    const syncStratz = vi.spyOn(ingestion, 'syncStratzStats');
    const syncGameData = vi.spyOn(ingestion, 'syncGameData');
    return {
      runs: new Dota2RunService(ingestion, jobs, config),
      syncStratz,
      syncGameData,
    };
  };

  it('does the work of the worker in one run', async () => {
    const { runs } = createService();

    const result = await runs.run({ minutes: 15 }, now);

    expect(result).toMatchObject({
      ok: true,
      gameData: true,
      deleted: 0,
      proMatches: 1,
      publicMatches: 1,
      stratz: { positions: 0, talents: 0, items: 3, lanes: 0 },
      details: 2,
      stats: true,
      errors: {},
    });
    expect(await prisma.heroStat.count()).toBeGreaterThan(0);
    // the summary is kept for /ingestion/status
    const state = await jobs.getState('ingestion');
    expect(state?.lastResult).toMatchObject({ ok: true, details: 2 });
    // the lock is released at the end
    expect(await jobs.tryLock('ingestion', 1000, now)).toBe(true);
  });

  it('syncs the game data and STRATZ in every run, with no interval of its own', async () => {
    const { runs, syncStratz, syncGameData } = createService();
    await runs.run({ minutes: 15 }, now);

    // a minute later: the scheduler decides how often
    const next = await runs.run(
      { minutes: 15 },
      new Date(now.getTime() + 60 * 1000),
    );

    expect(next).toMatchObject({ gameData: true, stratz: expect.any(Object) });
    expect(syncGameData).toHaveBeenCalledTimes(2);
    expect(syncStratz).toHaveBeenCalledTimes(2);
  });

  it('fetches the days of STRATZ of the period, STRATZ_DAYS without one', async () => {
    const { runs, syncStratz } = createService();

    const withPeriod = await runs.run({ minutes: 15, period: 3 }, now);
    const withoutPeriod = await runs.run(
      { minutes: 15 },
      new Date(now.getTime() + 60 * 1000),
    );

    expect(syncStratz.mock.calls.map(([days]) => days)).toEqual([3, 14]);
    expect(withPeriod.stratzDays).toBe(3);
    expect(withoutPeriod.stratzDays).toBe(14);
  });

  it('refuses a run while another one holds the lock', async () => {
    const { runs } = createService();
    await jobs.tryLock('ingestion', 60_000, now);

    await expect(runs.run({ minutes: 15 }, now)).rejects.toThrow(
      ConflictException,
    );
  });

  it('reports a failed step and goes on with the others', async () => {
    const { runs } = createService({
      getPublicMatches: async () => {
        throw new Error('OpenDota is down');
      },
    });

    const result = await runs.run({ minutes: 15 }, now);

    expect(result).toMatchObject({
      ok: false,
      proMatches: 1,
      publicMatches: null,
      stats: true,
      errors: { publicMatches: 'OpenDota is down' },
    });
    expect(await jobs.tryLock('ingestion', 1000, now)).toBe(true);
  });
});
