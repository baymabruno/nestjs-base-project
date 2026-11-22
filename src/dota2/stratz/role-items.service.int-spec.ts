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
import { RoleItemsService } from './role-items.service.js';

describe('RoleItemsService', () => {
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

  it('stores nothing without heroes', async () => {
    expect(await new RoleItemsService(prisma, fakeStratz()).sync()).toBe(0);
  });

  it('replaces the timings and the starting items', async () => {
    await new GameDataService(prisma, fakeOpenDota()).sync();
    await prisma.heroRoleStartingItem.create({
      data: { heroId: 2, position: 3, itemId: 1, matches: 1, wins: 1 },
    });

    expect(await new RoleItemsService(prisma, fakeStratz()).sync()).toBe(3);

    expect(
      await prisma.heroRoleItemTiming.findMany({ orderBy: { itemId: 'asc' } }),
    ).toEqual([
      {
        heroId: 1,
        position: 1,
        itemId: 48,
        minute: 12,
        matches: 200,
        wins: 110,
      },
      {
        heroId: 1,
        position: 1,
        itemId: 145,
        minute: 14,
        matches: 300,
        wins: 160,
      },
    ]);
    expect(await prisma.heroRoleStartingItem.findMany()).toEqual([
      { heroId: 1, position: 1, itemId: 44, matches: 900, wins: 470 },
    ]);
  });

  it('keeps the items when STRATZ answers for too few heroes', async () => {
    await new GameDataService(prisma, fakeOpenDota()).sync();
    await prisma.heroRoleItemTiming.create({
      data: {
        heroId: 2,
        position: 3,
        itemId: 1,
        minute: 10,
        matches: 50,
        wins: 25,
      },
    });
    await prisma.heroRoleStartingItem.create({
      data: { heroId: 2, position: 3, itemId: 1, matches: 1, wins: 1 },
    });
    // the first days of a patch: an empty answer
    const stratz = {
      ...fakeStratz(),
      getRoleItemTimings: async () => [],
      getRoleBootTimings: async () => [],
      getRoleStartingItems: async () => [],
    } as unknown as ReturnType<typeof fakeStratz>;

    expect(await new RoleItemsService(prisma, stratz).sync()).toBe(0);

    expect(await prisma.heroRoleItemTiming.count()).toBe(1);
    expect(await prisma.heroRoleStartingItem.count()).toBe(1);
  });

  it('replaces each table on its own, and never the purchases with boots alone', async () => {
    await new GameDataService(prisma, fakeOpenDota()).sync();
    await prisma.heroRoleItemTiming.create({
      data: {
        heroId: 2,
        position: 3,
        itemId: 1,
        minute: 10,
        matches: 50,
        wins: 25,
      },
    });
    // no purchases, but boots and starting items
    const stratz = {
      ...fakeStratz(),
      getRoleItemTimings: async () => [],
    } as unknown as ReturnType<typeof fakeStratz>;

    expect(await new RoleItemsService(prisma, stratz).sync()).toBe(1);

    // the purchases kept as they were; the starting items replaced
    expect(await prisma.heroRoleItemTiming.findMany()).toMatchObject([
      { heroId: 2, itemId: 1 },
    ]);
    expect(await prisma.heroRoleStartingItem.findMany()).toMatchObject([
      { heroId: 1, itemId: 44 },
    ]);
  });
});
