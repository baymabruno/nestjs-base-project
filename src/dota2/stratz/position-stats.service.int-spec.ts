import {
  createTestPrisma,
  resetDatabase,
} from '../../../test/support/database.js';
import { fakeStratz } from '../../../test/support/opendota-fakes.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PositionStatsService } from './position-stats.service.js';

// 2026-10-10 12:30 UTC: today (10/10) is still filling up
const now = new Date('2026-10-10T12:30:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;

/** A row of the UTC day `daysAgo` days before today (10/10) */
const row = (daysAgo: number, heroId: number, matches = 10) => ({
  day: new Date(Date.parse('2026-10-10T00:00:00Z') - daysAgo * DAY_MS),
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

  it('keeps the last 14 complete days, without today', async () => {
    const stored = await new PositionStatsService(
      prisma,
      fakeStratz([
        // today: still filling up, left out
        row(0, 1, 1000),
        // yesterday and the 14th day before today: kept, one row per day
        row(1, 1, 10),
        row(14, 1, 40),
        // the 15th day: out of the 14 days
        row(15, 1, 2000),
        row(1, 2, 7),
      ]),
    ).sync(now);

    expect(stored).toBe(3);
    const rows = await prisma.heroPositionDailyStat.findMany({
      orderBy: [{ heroId: 'asc' }, { day: 'asc' }],
    });
    expect(
      rows.map((r) => [r.heroId, r.day.toISOString().slice(0, 10), r.matches]),
    ).toEqual([
      [1, '2026-09-26', 40],
      [1, '2026-10-09', 10],
      [2, '2026-10-09', 7],
    ]);
  });

  it('replaces the days STRATZ sends again and keeps the others', async () => {
    await new PositionStatsService(
      prisma,
      fakeStratz([row(2, 1, 30), row(1, 1)]),
    ).sync(now);

    // a later run with yesterday only: yesterday replaced, the day before kept
    await new PositionStatsService(prisma, fakeStratz([row(1, 2, 80)])).sync(
      now,
    );

    const rows = await prisma.heroPositionDailyStat.findMany({
      orderBy: { day: 'asc' },
    });
    expect(
      rows.map((r) => [r.day.toISOString().slice(0, 10), r.heroId, r.matches]),
    ).toEqual([
      ['2026-10-08', 1, 30],
      ['2026-10-09', 2, 80],
    ]);
  });

  it('fetches only the days asked, keeping the others', async () => {
    const stratz = fakeStratz([row(3, 1, 30), row(2, 1, 20), row(1, 1, 10)]);
    const asked: number[] = [];
    const counting = {
      ...stratz,
      getHeroPositionDays: async (days: number) => {
        asked.push(days);
        return stratz.getHeroPositionDays(days);
      },
    } as typeof stratz;
    await new PositionStatsService(prisma, stratz).sync(now);

    // a later run of the last 2 days: yesterday and the day before
    await new PositionStatsService(prisma, {
      ...counting,
      getHeroPositionDays: async (days: number) => {
        asked.push(days);
        return [row(3, 2, 999), row(2, 2, 22), row(1, 2, 11)];
      },
    } as typeof stratz).sync(now, 2);

    expect(asked).toEqual([3]);
    const rows = await prisma.heroPositionDailyStat.findMany({
      orderBy: { day: 'asc' },
    });
    // the 3rd day before today is kept as it was
    expect(
      rows.map((r) => [r.day.toISOString().slice(0, 10), r.heroId, r.matches]),
    ).toEqual([
      ['2026-10-07', 1, 30],
      ['2026-10-08', 2, 22],
      ['2026-10-09', 2, 11],
    ]);
  });

  it('deletes the days older than 14 days before the latest', async () => {
    await new PositionStatsService(prisma, fakeStratz([row(14, 1)])).sync(now);

    // 10 days later: the stored day is now out of the 14 days
    const later = new Date(now.getTime() + 10 * DAY_MS);
    await new PositionStatsService(prisma, fakeStratz([row(-9, 1)])).sync(
      later,
    );

    const rows = await prisma.heroPositionDailyStat.findMany();
    expect(rows.map((r) => r.day.toISOString().slice(0, 10))).toEqual([
      '2026-10-19',
    ]);
  });

  it('deletes a stored day that is not complete yet', async () => {
    // the older sync stored the last 24 hours under the day they ended: today
    await prisma.heroPositionDailyStat.create({
      data: { ...row(0, 1, 999), day: new Date('2026-10-10T00:00:00Z') },
    });

    await new PositionStatsService(prisma, fakeStratz([row(1, 1)])).sync(now);

    const rows = await prisma.heroPositionDailyStat.findMany();
    expect(rows.map((r) => r.day.toISOString().slice(0, 10))).toEqual([
      '2026-10-09',
    ]);
  });

  it('keeps the previous days when STRATZ has no complete day', async () => {
    await new PositionStatsService(prisma, fakeStratz([row(1, 1)])).sync(now);

    expect(
      await new PositionStatsService(prisma, fakeStratz([row(0, 1)])).sync(now),
    ).toBe(0);
    expect(await prisma.heroPositionDailyStat.count()).toBe(1);
  });
});
