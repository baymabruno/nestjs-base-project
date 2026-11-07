import {
  createTestPrisma,
  resetDatabase,
} from '../../../test/support/database.js';
import { fakeStratz } from '../../../test/support/opendota-fakes.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PositionStatsService } from './position-stats.service.js';

// 2026-10-10 12:30 UTC: the 12h hour is still filling up
const now = new Date('2026-10-10T12:30:00Z');
const HOUR_MS = 60 * 60 * 1000;

/** A row of the hour that started `hoursAgo` complete hours before 12h */
const row = (hoursAgo: number, heroId: number, matches = 10) => ({
  hour: new Date(Date.parse('2026-10-10T12:00:00Z') - hoursAgo * HOUR_MS),
  position: 1,
  rankBracket: 8,
  heroId,
  matches,
  wins: 5,
});

describe('PositionStatsService', () => {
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

  it('reports whether STRATZ is configured', () => {
    expect(new PositionStatsService(prisma, fakeStratz()).isConfigured).toBe(
      true,
    );
    expect(
      new PositionStatsService(prisma, fakeStratz([], false)).isConfigured,
    ).toBe(false);
  });

  it('sums the last 24 complete hours, without the current one', async () => {
    const stored = await new PositionStatsService(
      prisma,
      fakeStratz([
        // the current hour (12h): still filling up, left out
        row(0, 1, 1000),
        // 11h and 10h of today, and 12h of yesterday (the 24th hour)
        row(1, 1, 10),
        row(2, 1, 20),
        row(24, 1, 40),
        // 11h of yesterday: the 25th hour, out of the period
        row(25, 1, 2000),
        row(1, 2, 7),
      ]),
    ).sync(now);

    expect(stored).toBe(2);
    const rows = await prisma.heroPositionDailyStat.findMany({
      orderBy: { heroId: 'asc' },
    });
    expect(rows.map((r) => [r.heroId, r.matches, r.wins])).toEqual([
      [1, 70, 15],
      [2, 7, 5],
    ]);
    // the day the period ends (12h of today)
    expect(rows[0].day.toISOString().slice(0, 10)).toBe('2026-10-10');
  });

  it('replaces the previous period', async () => {
    await new PositionStatsService(prisma, fakeStratz([row(1, 1)])).sync(now);

    await new PositionStatsService(prisma, fakeStratz([row(1, 2, 80)])).sync(
      now,
    );

    const rows = await prisma.heroPositionDailyStat.findMany();
    expect(rows.map((r) => [r.heroId, r.matches])).toEqual([[2, 80]]);
  });

  it('keeps the previous period when STRATZ has no complete hour', async () => {
    await new PositionStatsService(prisma, fakeStratz([row(1, 1)])).sync(now);

    expect(
      await new PositionStatsService(prisma, fakeStratz([row(0, 1)])).sync(now),
    ).toBe(0);
    expect(await prisma.heroPositionDailyStat.count()).toBe(1);
  });
});
