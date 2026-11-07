import { fakeGameTools } from '../../../test/support/battlefield6-fakes.js';
import {
  createTestPrisma,
  resetDatabase,
} from '../../../test/support/database.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { SeasonsService } from './seasons.service.js';

describe('SeasonsService', () => {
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

  it('has no current season before the first sync', async () => {
    expect(
      await new SeasonsService(prisma, fakeGameTools()).current(),
    ).toBeNull();
  });

  it('takes the season after the last one ended as the current one', async () => {
    const seasons = new SeasonsService(prisma, fakeGameTools());

    const current = await seasons.sync();

    const season5 = {
      name: 'Season5',
      number: 5,
      startedAt: new Date('2026-10-13T12:00:00Z'),
    };
    expect(current).toEqual(season5);
    expect(await seasons.current()).toEqual(season5);
    // the ranked seasons are left out
    expect(
      await prisma.bf6Season.findMany({ orderBy: { number: 'asc' } }),
    ).toEqual([
      {
        name: 'Season3',
        number: 3,
        startedAt: new Date('2026-05-12T00:00:00Z'),
        endedAt: new Date('2026-07-21T00:00:00Z'),
      },
      {
        name: 'Season4',
        number: 4,
        startedAt: new Date('2026-07-21T00:00:00Z'),
        endedAt: new Date('2026-10-13T12:00:00Z'),
      },
      { ...season5, endedAt: null },
    ]);
  });

  it('replaces the seasons when a new one ends', async () => {
    await new SeasonsService(prisma, fakeGameTools()).sync();
    const later = fakeGameTools({
      overrides: {
        getPastSeasons: async () => ({
          seasons: [
            {
              name: 'Season5',
              validUntil: {
                start: { seconds: Date.parse('2026-10-13T12:00:00Z') / 1000 },
                end: { seconds: Date.parse('2027-01-10T00:00:00Z') / 1000 },
              },
            },
          ],
        }),
      },
    });

    const seasons = new SeasonsService(prisma, later);
    expect(await seasons.sync()).toMatchObject({ name: 'Season6' });
    expect(await prisma.bf6Season.count({ where: { endedAt: null } })).toBe(1);
  });

  it('fails without regular seasons, keeping the stored ones', async () => {
    await new SeasonsService(prisma, fakeGameTools()).sync();
    const none = fakeGameTools({
      overrides: { getPastSeasons: async () => ({ seasons: [] }) },
    });

    await expect(new SeasonsService(prisma, none).sync()).rejects.toThrow(
      'GameTools listed no seasons',
    );
    expect(await prisma.bf6Season.count()).toBe(3);
  });
});
