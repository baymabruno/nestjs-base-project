import { NotFoundException } from '@nestjs/common';
import {
  createTestPrisma,
  resetDatabase,
} from '../../../test/support/database.js';
import { fakeOpenDota } from '../../../test/support/opendota-fakes.js';
import { GameDataService } from '../game-data/game-data.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RolesService } from './roles.service.js';

const now = new Date('2026-10-12T12:00:00Z');
const query = { minMatches: 1, period: '1d' as const };

describe('RolesService', () => {
  let prisma: PrismaService;
  let service: RolesService;

  beforeAll(() => {
    prisma = createTestPrisma();
    service = new RolesService(prisma);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    // heroes 1 (Anti-Mage) and 2 (Axe); patch 7.41 since 2026-03-24
    await new GameDataService(prisma, fakeOpenDota()).sync();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const store = (
    rows: {
      day?: string;
      position?: number;
      rankBracket?: number;
      heroId: number;
      matches: number;
      wins: number;
    }[],
  ) =>
    prisma.heroPositionDailyStat.createMany({
      data: rows.map(({ day = '2026-10-10', ...row }) => ({
        position: 1,
        rankBracket: 7,
        ...row,
        day: new Date(`${day}T00:00:00Z`),
      })),
    });

  describe('getHeroes', () => {
    it('is unavailable without data', async () => {
      expect(await service.getHeroes(query, now)).toEqual({
        available: false,
        period: '1d',
        day: null,
        from: null,
        includesPreviousPatch: false,
        matches: 0,
        heroes: [],
      });
    });

    it('ranks the heroes of a role with a score and a tier', async () => {
      await store([
        { heroId: 1, matches: 1000, wins: 560 },
        { heroId: 2, matches: 1000, wins: 450 },
      ]);

      const result = await service.getHeroes({ ...query, position: 1 }, now);

      // 2 players per match in a position
      expect(result).toMatchObject({
        available: true,
        day: '2026-10-10',
        matches: 1000,
      });
      expect(result.heroes).toEqual([
        expect.objectContaining({
          id: 1,
          localizedName: 'Anti-Mage',
          winRate: 0.56,
          pickRate: 1,
          // stretched among the heroes of the role: the best at 99
          score: 99,
          tier: 'S',
        }),
        expect.objectContaining({ id: 2, winRate: 0.45, score: 0, tier: 'D' }),
      ]);
    });

    it('counts the pick rate too, as Dota2ProTracker does', async () => {
      // hero 1 wins more (55%), hero 2 is picked twice as much: the draft
      // priority outweighs 5 points of win rate
      await store([
        { heroId: 1, matches: 1000, wins: 550 },
        { heroId: 2, matches: 3000, wins: 1500 },
      ]);

      const { heroes } = await service.getHeroes(
        { ...query, position: 1 },
        now,
      );

      expect(heroes.map((hero) => [hero.id, hero.score])).toEqual([
        [2, 99],
        [1, 0],
      ]);
    });

    it('adds the bans of the hero in the share of its picks in the role', async () => {
      // 2000 carry players (1000 matches); hero 1 plays 3 of its 4 picks as
      // carry and is banned in 20 of the 100 matches with the draft known
      await store([
        { heroId: 1, matches: 300, wins: 150 },
        { heroId: 2, matches: 300, wins: 150 },
        // a hero out of the game data: only counts in the total
        { heroId: 99, matches: 1400, wins: 700 },
        { heroId: 1, position: 2, matches: 100, wins: 50 },
      ]);
      await prisma.heroBanStat.create({
        data: {
          patchId: 60,
          source: 'PUBLIC',
          rankBracket: 7,
          heroId: 1,
          bans: 20,
        },
      });
      await prisma.banSampleStat.create({
        data: { patchId: 60, source: 'PUBLIC', rankBracket: 7, matches: 100 },
      });

      const { heroes } = await service.getHeroes(
        { ...query, position: 1 },
        now,
      );
      const byId = new Map(heroes.map((hero) => [hero.id, hero]));

      // pick rate 300 / 1000; bans 0.2 in 3/4 of the picks: 0.3 + 0.15
      expect(byId.get(1)).toMatchObject({ pickRate: 0.3, contestRate: 0.45 });
      // without bans the contest rate is the pick rate
      expect(byId.get(2)).toMatchObject({ pickRate: 0.3, contestRate: 0.3 });
      // the bans raise the score of hero 1 above hero 2 (same win rate)
      expect(heroes.map((hero) => hero.id)).toEqual([1, 2]);
    });

    it('filters by position, rank and minimum sample', async () => {
      await store([
        { heroId: 1, position: 1, rankBracket: 7, matches: 100, wins: 50 },
        { heroId: 1, position: 2, rankBracket: 8, matches: 300, wins: 150 },
        { heroId: 2, position: 1, rankBracket: 7, matches: 20, wins: 10 },
      ]);

      const total = async (filters: object) =>
        (await service.getHeroes({ ...query, ...filters }, now)).heroes.map(
          (hero) => [hero.id, hero.matches],
        );
      expect(await total({})).toEqual([
        [1, 400],
        [2, 20],
      ]);
      expect(await total({ position: 2 })).toEqual([[1, 300]]);
      expect(await total({ bracket: 'divine' })).toEqual([
        [1, 100],
        [2, 20],
      ]);
      expect(await total({ minMatches: 50 })).toEqual([[1, 400]]);
    });

    it('uses only the latest day', async () => {
      await store([
        { heroId: 1, day: '2026-10-08', matches: 10, wins: 5 },
        { heroId: 1, day: '2026-10-10', matches: 20, wins: 10 },
      ]);

      const result = await service.getHeroes(query, now);

      expect(result.day).toBe('2026-10-10');
      expect(result.heroes[0].matches).toBe(20);
    });

    it('is unavailable when the latest day is before the current patch', async () => {
      await prisma.patch.create({
        data: {
          id: 61,
          name: '7.42',
          releasedAt: new Date('2026-10-11T10:00:00Z'),
        },
      });
      await store([{ heroId: 1, matches: 20, wins: 10 }]);

      expect((await service.getHeroes(query, now)).available).toBe(false);
    });

    it('gives the top score to a single hero, the best of its role', async () => {
      await store([{ heroId: 1, matches: 200, wins: 100 }]);

      const [hero] = (await service.getHeroes(query, now)).heroes;

      expect(hero).toMatchObject({ score: 99, tier: 'S' });
    });

    it('sums the days of each period: the latest day, 7 or 14 days', async () => {
      await store([
        // the latest day, 6 days before it (in 7d) and 13 before (in 14d)
        { day: '2026-10-10', heroId: 1, matches: 200, wins: 100 },
        { day: '2026-10-04', heroId: 1, matches: 100, wins: 80 },
        { day: '2026-09-27', heroId: 1, matches: 50, wins: 10 },
        // 14 days before the latest: out of every period
        { day: '2026-09-26', heroId: 1, matches: 1000, wins: 0 },
      ]);
      const of = async (period: '1d' | '7d' | '14d') => {
        const result = await service.getHeroes({ ...query, period }, now);
        return [result.from, result.day, result.heroes[0].matches];
      };

      expect(await of('1d')).toEqual(['2026-10-10', '2026-10-10', 200]);
      expect(await of('7d')).toEqual(['2026-10-04', '2026-10-10', 300]);
      expect(await of('14d')).toEqual(['2026-09-27', '2026-10-10', 350]);
    });

    it('counts the day the patch came out as a day of the previous patch', async () => {
      // released at 21:00 of 10/10: most of that day is of the patch before
      await prisma.patch.create({
        data: {
          id: 99,
          name: '7.42',
          releasedAt: new Date('2026-10-10T21:00:00Z'),
        },
      });
      await store([{ day: '2026-10-10', heroId: 1, matches: 200, wins: 100 }]);

      const result = await service.getHeroes(query, now);

      expect(result).toMatchObject({
        available: true,
        includesPreviousPatch: true,
      });
    });

    it('tells when the period holds days of the previous patch', async () => {
      await prisma.patch.create({
        data: {
          id: 99,
          name: '7.42',
          releasedAt: new Date('2026-10-08T00:00:00Z'),
        },
      });
      await store([
        { day: '2026-10-10', heroId: 1, matches: 200, wins: 100 },
        { day: '2026-10-05', heroId: 1, matches: 100, wins: 50 },
      ]);

      const day = await service.getHeroes(query, now);
      const week = await service.getHeroes({ ...query, period: '7d' }, now);

      expect(day.includesPreviousPatch).toBe(false);
      expect(week).toMatchObject({
        includesPreviousPatch: true,
        from: '2026-10-05',
      });
    });

    it('lists the heroes with 100 matches or fewer after the ranked ones, without a score', async () => {
      await store([
        { heroId: 1, matches: 200, wins: 100 },
        { heroId: 2, matches: 100, wins: 70 },
      ]);

      const { heroes } = await service.getHeroes(query, now);

      // the ranking (and its stretch) has only the hero with more than 100
      expect(
        heroes.map(({ id, score, tier }) => ({ id, score, tier })),
      ).toEqual([
        { id: 1, score: 99, tier: 'S' },
        { id: 2, score: null, tier: null },
      ]);
      // the default minimum leaves them out, as before
      expect(
        (
          await service.getHeroes({ ...query, minMatches: 101 }, now)
        ).heroes.map((hero) => hero.id),
      ).toEqual([1]);
    });
  });

  describe('getHeroRoles', () => {
    it('is unavailable without data', async () => {
      expect(
        await service.getHeroRoles(1, { period: '1d' }, now),
      ).toMatchObject({
        available: false,
        positions: [],
        mostPlayed: null,
      });
    });

    it('returns the hero in each position with the share and the score', async () => {
      await store([
        // Anti-Mage: mostly carry, a few matches as mid
        { heroId: 1, position: 1, matches: 900, wins: 500 },
        { heroId: 1, position: 2, matches: 100, wins: 40 },
        { heroId: 2, position: 1, matches: 900, wins: 400 },
        { heroId: 2, position: 2, matches: 300, wins: 160 },
      ]);

      const result = await service.getHeroRoles(1, { period: '1d' }, now);

      expect(result).toMatchObject({
        available: true,
        day: '2026-10-10',
        all: { matches: 1000, wins: 540, winRate: 0.54 },
        mostPlayed: 1,
      });
      expect(result.positions).toHaveLength(5);
      expect(result.positions[0]).toEqual({
        position: 1,
        matches: 900,
        wins: 500,
        winRate: 0.5556,
        share: 0.9,
        winRateLow: expect.any(Number),
        // 900 of the 900 carry matches (2 per match)
        pickRate: 1,
        rank: 1,
        rankedHeroes: 2,
        // the best of the 2 carries: same pick rate, higher win rate
        score: 99,
        tier: 'S',
        // no lane data in this test
        lane: null,
      });
      // 100 matches as mid: not ranked (more than 100 are needed)
      expect(result.positions[1]).toMatchObject({
        matches: 100,
        share: 0.1,
        rank: null,
        score: null,
        tier: null,
      });
      expect(result.positions[2]).toMatchObject({
        position: 3,
        matches: 0,
        winRate: null,
        winRateLow: null,
        rank: null,
        score: null,
      });
    });

    it('adds the lane phase of each role, with the partner heroes', async () => {
      await store([{ heroId: 1, position: 1, matches: 900, wins: 500 }]);
      await prisma.heroLaneStat.create({
        data: {
          heroId: 1,
          position: 1,
          matches: 200,
          stompWins: 20,
          wins: 60,
          draws: 50,
          losses: 50,
          stompLosses: 20,
          // hero 99 does not exist: left out
          partners: [2, 99],
          strongAgainst: [2],
          updatedAt: now,
        },
      });

      const { positions } = await service.getHeroRoles(
        1,
        { period: '1d' },
        now,
      );

      expect(positions[0].lane).toEqual({
        matches: 200,
        stompWin: 0.1,
        win: 0.3,
        draw: 0.25,
        loss: 0.25,
        stompLoss: 0.1,
        partners: [
          {
            id: 2,
            name: expect.any(String),
            localizedName: expect.any(String),
          },
        ],
        strongAgainst: [
          {
            id: 2,
            name: expect.any(String),
            localizedName: expect.any(String),
          },
        ],
      });
      expect(positions[1].lane).toBeNull();
    });

    it('ranks a role only with more than 100 matches of the hero', async () => {
      await store([
        { heroId: 1, position: 1, matches: 100, wins: 60 },
        { heroId: 2, position: 1, matches: 500, wins: 250 },
        { heroId: 1, position: 2, matches: 101, wins: 50 },
      ]);

      const [carry, mid, offlane] = (
        await service.getHeroRoles(1, { period: '1d' }, now)
      ).positions;

      // 100 matches: shown, but not ranked nor scored
      expect(carry).toMatchObject({
        matches: 100,
        rank: null,
        rankedHeroes: 1,
        score: null,
      });
      expect(mid).toMatchObject({ matches: 101, rank: 1, rankedHeroes: 1 });
      expect(mid.score).not.toBeNull();
      // a role without matches has no score
      expect(offlane).toMatchObject({ matches: 0, score: null, rank: null });
    });

    it('filters by rank', async () => {
      await store([
        { heroId: 1, position: 1, rankBracket: 7, matches: 100, wins: 50 },
        { heroId: 1, position: 1, rankBracket: 8, matches: 300, wins: 150 },
      ]);

      const result = await service.getHeroRoles(
        1,
        { bracket: 'immortal', period: '1d' },
        now,
      );

      expect(result.all.matches).toBe(300);
    });

    it('sums the days of the period for the hero and its roles', async () => {
      await store([
        { day: '2026-10-10', heroId: 1, position: 1, matches: 200, wins: 100 },
        { day: '2026-10-05', heroId: 1, position: 1, matches: 100, wins: 80 },
      ]);

      const day = await service.getHeroRoles(1, { period: '1d' }, now);
      const week = await service.getHeroRoles(1, { period: '7d' }, now);

      expect(day).toMatchObject({ from: '2026-10-10', all: { matches: 200 } });
      expect(week).toMatchObject({
        period: '7d',
        from: '2026-10-05',
        day: '2026-10-10',
        all: { matches: 300, wins: 180 },
      });
    });

    it('rejects an unknown hero', async () => {
      await expect(
        service.getHeroRoles(999, { period: '1d' }, now),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
