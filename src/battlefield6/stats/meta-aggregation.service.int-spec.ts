import { ConfigService } from '@nestjs/config';
import {
  elr40,
  m433,
  profile,
} from '../../../test/support/battlefield6-fakes.js';
import {
  createTestPrisma,
  resetDatabase,
} from '../../../test/support/database.js';
import { Env } from '../../config/env.validation.js';
import {
  Bf6MetaWindow,
  Bf6Platform,
  Bf6PlayerSource,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PlayersService } from '../collection/players.service.js';
import { MetaAggregationService } from './meta-aggregation.service.js';
import { adjustedKpm, rawScore } from './score.js';

const now = new Date('2026-11-07T12:00:00Z');
const seasonStart = new Date('2026-10-13T12:00:00Z');
const HOUR_MS = 60 * 60 * 1000;
const ago = (hours: number) => new Date(now.getTime() - hours * HOUR_MS);

interface Change {
  kills?: number;
  seconds?: number;
  fired?: number;
  hit?: number;
  headshots?: number;
  damage?: number;
}

describe('MetaAggregationService', () => {
  let prisma: PrismaService;

  beforeAll(() => {
    prisma = createTestPrisma();
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await prisma.bf6Weapon.createMany({
      data: [
        { id: 'wp_ar_m433', name: 'M433', type: 'Assault Rifles' },
        { id: 'wp_snp_cdx40', name: 'ELR-40', type: 'Rifles' },
      ],
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const service = (minPlayers = 1, minMinutes = 1) =>
    new MetaAggregationService(
      prisma,
      new ConfigService({
        BF6_META_MIN_PLAYERS: minPlayers,
        BF6_META_MIN_MINUTES: minMinutes,
      }) as ConfigService<Env, true>,
    );

  /** A change of a weapon checked `hoursAgo`, in a period of `period` hours */
  const change = async (
    playerId: bigint,
    weaponId: string,
    hoursAgo: number,
    period: number,
    {
      kills = 0,
      seconds = 0,
      fired = 0,
      hit = 0,
      headshots = 0,
      damage = 0,
    }: Change,
  ) => {
    await prisma.bf6Player.createMany({
      data: [
        {
          id: playerId,
          platform: Bf6Platform.PC,
          source: Bf6PlayerSource.SEED,
        },
      ],
      skipDuplicates: true,
    });
    await prisma.bf6PlayerWeaponSnapshot.create({
      data: {
        playerId,
        weaponId,
        takenAt: ago(hoursAgo),
        periodStart: ago(hoursAgo + period),
        // the totals do not matter to the meta: only the changes
        kills: 1000,
        headshotKills: 100,
        shotsFired: 10_000n,
        shotsHit: 2000n,
        seconds: 100_000,
        damage: 100_000n,
        dKills: kills,
        dHeadshots: headshots,
        dShotsFired: fired,
        dShotsHit: hit,
        dSeconds: seconds,
        dDamage: BigInt(damage),
      },
    });
  };

  const meta = (window: Bf6MetaWindow) =>
    prisma.bf6WeaponMetaSummary.findMany({
      where: { window },
      orderBy: { weaponId: 'asc' },
    });
  const row = async (window: Bf6MetaWindow, weaponId: string) =>
    (await meta(window)).find((item) => item.weaponId === weaponId);

  // two players active in the last day
  const twoPlayers = async () => {
    await change(1n, 'wp_ar_m433', 2, 24, {
      kills: 10,
      seconds: 600,
      fired: 200,
      hit: 50,
      headshots: 2,
      damage: 1000,
    });
    await change(2n, 'wp_ar_m433', 3, 24, { kills: 5, seconds: 600 });
    await change(2n, 'wp_snp_cdx40', 3, 24, {
      kills: 6,
      seconds: 1200,
      fired: 10,
      hit: 8,
      headshots: 4,
    });
  };

  it('calculates the numbers of each weapon in the window', async () => {
    await twoPlayers();

    expect(await service().refresh(seasonStart, now)).toEqual({
      DAY: 2,
      WEEK: 2,
    });

    const m = (await row('DAY', 'wp_ar_m433'))!;
    expect(m).toMatchObject({
      windowStart: ago(24),
      windowEnd: now,
      players: 2,
      samplePlayers: 2,
      kills: 15,
      headshotKills: 2,
      shotsFired: 200n,
      shotsHit: 50n,
      damage: 1000n,
      significant: true,
      computedAt: now,
    });
    expect(m.minutes).toBeCloseTo(20);
    expect(m.pickRate).toBeCloseTo(1);
    expect(m.usageRate).toBeCloseTo(0.5);
    expect(m.kpm).toBeCloseTo(0.75);
    expect(m.accuracy).toBeCloseTo(0.25);
    expect(m.headshotRate).toBeCloseTo(2 / 15);
    // the average of the sample: 21 kills in 40 minutes
    expect(m.adjustedKpm).toBeCloseTo(adjustedKpm(15, 20, 21 / 40));

    const e = (await row('DAY', 'wp_snp_cdx40'))!;
    expect(e).toMatchObject({ players: 1, kills: 6 });
    expect(e.pickRate).toBeCloseTo(0.5);
    expect(e.usageRate).toBeCloseTo(0.5);
    expect(e.kpm).toBeCloseTo(0.3);
    expect(e.accuracy).toBeCloseTo(0.8);
    expect(e.headshotRate).toBeCloseTo(4 / 6);
  });

  it('scores the ranked weapons from 0 to 99 by the formula of score.ts', async () => {
    await twoPlayers();

    await service().refresh(seasonStart, now);

    const mean = 21 / 40;
    const m433Raw = rawScore(50, adjustedKpm(15, 20, mean), mean);
    const elrRaw = rawScore(50, adjustedKpm(6, 20, mean), mean);
    expect(m433Raw).toBeGreaterThan(elrRaw);
    expect(await row('DAY', 'wp_ar_m433')).toMatchObject({
      score: 99,
      tier: 'S',
    });
    expect(await row('DAY', 'wp_snp_cdx40')).toMatchObject({
      score: 0,
      tier: 'D',
    });
  });

  it('ranks only the weapons with enough players and minutes', async () => {
    await twoPlayers();

    await service(2, 15).refresh(seasonStart, now);

    // the ELR-40: one player
    expect(await row('DAY', 'wp_snp_cdx40')).toMatchObject({
      significant: false,
      score: null,
      tier: null,
    });
    // the only one ranked: in the middle
    expect(await row('DAY', 'wp_ar_m433')).toMatchObject({
      significant: true,
      score: 50,
      tier: 'B',
    });

    await service(2, 21).refresh(seasonStart, now);
    expect(await row('DAY', 'wp_ar_m433')).toMatchObject({
      significant: false,
    });
  });

  it('counts in the pick rate the players with 3 minutes or more', async () => {
    await change(1n, 'wp_ar_m433', 2, 24, { kills: 1, seconds: 179 });
    await change(2n, 'wp_ar_m433', 2, 24, { kills: 1, seconds: 180 });

    await service().refresh(seasonStart, now);

    expect(await row('DAY', 'wp_ar_m433')).toMatchObject({
      players: 1,
      samplePlayers: 2,
      pickRate: 0.5,
    });
  });

  it('counts a change only in the windows its period fits', async () => {
    // a daily player: in both windows
    await change(1n, 'wp_ar_m433', 1, 24, { kills: 1, seconds: 300 });
    // a weekly player checked an hour ago: its change spans 7 days, so it is
    // not in the last 24 hours
    await change(2n, 'wp_ar_m433', 1, 7 * 24, { kills: 2, seconds: 300 });
    // checked 3 days ago: only in the week
    await change(3n, 'wp_ar_m433', 72, 24, { kills: 4, seconds: 300 });
    // a period started 30 hours ago still counts in the day (6 h of slack),
    // one of 31 hours does not
    await change(4n, 'wp_ar_m433', 0.5, 29.5, { kills: 8, seconds: 300 });
    await change(5n, 'wp_ar_m433', 0.5, 30.5, { kills: 16, seconds: 300 });
    // a change of a month: in no window
    await change(6n, 'wp_ar_m433', 1, 30 * 24, { kills: 32, seconds: 300 });

    await service().refresh(seasonStart, now);

    expect((await row('DAY', 'wp_ar_m433'))!.kills).toBe(1 + 8);
    expect((await row('WEEK', 'wp_ar_m433'))!.kills).toBe(1 + 2 + 4 + 8 + 16);
  });

  it('never counts a change of the previous season', async () => {
    const started = ago(48);
    await change(1n, 'wp_ar_m433', 1, 24, { kills: 1, seconds: 300 });
    // the period started before the season
    await change(2n, 'wp_ar_m433', 1, 72, { kills: 2, seconds: 300 });

    await service().refresh(started, now);

    const week = (await row('WEEK', 'wp_ar_m433'))!;
    expect(week.kills).toBe(1);
    expect(week.windowStart).toEqual(started);
  });

  it('leaves out what is not play', async () => {
    await change(1n, 'wp_ar_m433', 1, 24, { kills: 3, seconds: 300 });
    // more time than the window and its slack (30 hours)
    await change(2n, 'wp_ar_m433', 1, 24, { kills: 1, seconds: 30 * 3600 + 1 });
    // more hits than shots
    await change(3n, 'wp_ar_m433', 1, 24, {
      kills: 1,
      seconds: 300,
      fired: 5,
      hit: 6,
    });
    // more than 6 kills a minute
    await change(4n, 'wp_ar_m433', 1, 24, { kills: 31, seconds: 300 });
    // no time equipped
    await change(5n, 'wp_ar_m433', 1, 24, { kills: 1, seconds: 0 });

    await service().refresh(seasonStart, now);

    expect(await row('DAY', 'wp_ar_m433')).toMatchObject({
      kills: 3,
      samplePlayers: 1,
    });
  });

  it('keeps only the weapons of the catalog', async () => {
    await change(1n, 'wp_ar_m433', 1, 24, { kills: 1, seconds: 300 });
    await change(1n, 'wp_unknown', 1, 24, { kills: 1, seconds: 300 });

    await service().refresh(seasonStart, now);

    expect((await meta('DAY')).map((item) => item.weaponId)).toEqual([
      'wp_ar_m433',
    ]);
    // the unknown weapon still counts in the sample (its time is play)
    expect((await row('DAY', 'wp_ar_m433'))!.usageRate).toBeCloseTo(0.5);
  });

  it('replaces the rows of each window', async () => {
    await twoPlayers();
    const aggregation = service();
    await aggregation.refresh(seasonStart, now);

    await prisma.bf6PlayerWeaponSnapshot.deleteMany();
    expect(await aggregation.refresh(seasonStart, now)).toEqual({
      DAY: 0,
      WEEK: 0,
    });
    expect(await prisma.bf6WeaponMetaSummary.count()).toBe(0);
  });

  it('gives the totals now minus the totals at the start of the window', async () => {
    const players = new PlayersService(
      prisma,
      {} as never,
      new ConfigService({ BF6_REFRESH_HOURS: 24 }) as ConfigService<Env, true>,
    );
    // the same player checked every day: [kills, seconds] of the M433
    const checks: [number, number, number][] = [
      // hours ago, kills, seconds
      [96, 100, 6000],
      [72, 110, 6600],
      [48, 130, 7800],
      [24, 131, 7900],
      [1, 151, 9100],
    ];
    for (const [hours, kills, seconds] of checks) {
      const stored = await prisma.bf6Player.findUnique({ where: { id: 1n } });
      await players.saveCheck(
        profile(1n, [
          m433({ kills, timeEquipped: seconds }),
          elr40({ kills: 1, timeEquipped: 60 }),
        ]),
        ago(hours),
        { player: stored },
      );
    }

    await service().refresh(seasonStart, now);

    // the day: the check of an hour ago minus the one of 24 hours ago
    const day = (await row('DAY', 'wp_ar_m433'))!;
    expect(day.kills).toBe(151 - 131);
    expect(day.minutes).toBeCloseTo((9100 - 7900) / 60);
    // the week: the last check minus the first one (the baseline)
    const week = (await row('WEEK', 'wp_ar_m433'))!;
    expect(week.kills).toBe(151 - 100);
    expect(week.minutes).toBeCloseTo((9100 - 6000) / 60);
    // the ELR-40 never changed: not in the meta
    expect(await row('WEEK', 'wp_snp_cdx40')).toBeUndefined();
  });
});
