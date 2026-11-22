import {
  createTestPrisma,
  resetDatabase,
} from '../../../test/support/database.js';
import {
  fakeOpenDota,
  fakeStratz,
} from '../../../test/support/opendota-fakes.js';
import { GameDataService } from '../game-data/game-data.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { StratzClient } from './stratz.client.js';
import { LaneStatsService } from './lane-stats.service.js';

const NOW = new Date('2026-11-07T12:00:00Z');

/** Lanes of hero 1 as carry with hero2, the given results */
const lane = (
  heroId2: number,
  matches: number,
  { stompWins = 0, wins = 0, losses = 0, matchWins = 0 } = {},
) => ({
  heroId: 1,
  position: 1,
  heroId2,
  matches,
  stompWins,
  wins,
  draws: matches - stompWins - wins - losses,
  losses,
  stompLosses: 0,
  matchWins,
});

describe('LaneStatsService', () => {
  let prisma: PrismaService;

  beforeAll(() => {
    prisma = createTestPrisma();
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await new GameDataService(prisma, fakeOpenDota()).sync();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const createService = (
    opponents: ReturnType<typeof lane>[],
    partners: ReturnType<typeof lane>[],
  ) =>
    new LaneStatsService(prisma, {
      ...fakeStratz(),
      getLaneOutcomes: async (_heroIds: number[], isWith: boolean) =>
        isWith ? partners : opponents,
    } as unknown as StratzClient);

  it('sums how the lanes ended against every opponent', async () => {
    await createService(
      [
        lane(2, 100, { stompWins: 10, wins: 30, losses: 20 }),
        lane(3, 50, { wins: 10, losses: 30 }),
      ],
      [],
    ).sync(NOW);

    expect(await prisma.heroLaneStat.findFirst()).toMatchObject({
      heroId: 1,
      position: 1,
      matches: 150,
      stompWins: 10,
      wins: 40,
      draws: 50,
      losses: 50,
      stompLosses: 0,
    });
  });

  it('lists the partners it wins most with and the opponents it beats most', async () => {
    await createService(
      [
        // beats hero 2 in most lanes, loses to hero 3
        lane(2, 100, { wins: 70 }),
        lane(3, 100, { wins: 20 }),
        // too few lanes to be listed
        lane(4, 10, { wins: 10 }),
      ],
      [
        lane(5, 200, { matchWins: 90 }),
        lane(6, 200, { matchWins: 130 }),
        lane(7, 5, { matchWins: 5 }),
      ],
    ).sync(NOW);

    const stored = await prisma.heroLaneStat.findFirst();
    expect(stored?.strongAgainst).toEqual([2, 3]);
    expect(stored?.partners).toEqual([6, 5]);
  });

  it('replaces the previous week', async () => {
    await createService([lane(2, 100)], []).sync(NOW);
    await createService([lane(3, 40)], []).sync(NOW);

    expect(await prisma.heroLaneStat.findMany()).toMatchObject([
      { matches: 40 },
    ]);
  });

  it('keeps the lanes when STRATZ answers for no hero', async () => {
    await new GameDataService(prisma, fakeOpenDota()).sync();
    await prisma.heroLaneStat.create({
      data: {
        heroId: 1,
        position: 1,
        matches: 100,
        stompWins: 10,
        wins: 30,
        draws: 20,
        losses: 30,
        stompLosses: 10,
        partners: [],
        strongAgainst: [],
        updatedAt: new Date(),
      },
    });

    // fakeStratz has no lanes: the answer of the first days of a patch
    expect(await new LaneStatsService(prisma, fakeStratz()).sync()).toBe(0);

    expect(await prisma.heroLaneStat.count()).toBe(1);
  });
});
