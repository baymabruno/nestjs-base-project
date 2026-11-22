import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './support/app.js';
import { resetDatabase } from './support/database.js';
import { seedStats } from './support/seed.js';

// Dota 2 statistics routes, read from a database with known matches
describe('Dota 2 (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
    const prisma = app.get(PrismaService);
    await resetDatabase(prisma);
    await seedStats(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('/api/v1/dota2/meta (GET)', () => {
    return request(app.getHttpServer())
      .get('/api/v1/dota2/meta')
      .expect(200)
      .expect((res) =>
        expect(res.body).toMatchObject({
          patch: { name: '7.41' },
          matches: { pro: 1, public: 2 },
        }),
      );
  });

  it('/api/v1/dota2/heroes (GET)', () => {
    return request(app.getHttpServer())
      .get('/api/v1/dota2/heroes?source=public&minMatches=2')
      .expect(200)
      .expect((res) => {
        expect(res.body.patch.name).toBe('7.41');
        expect(res.body.heroes[0]).toMatchObject({
          id: 1,
          matches: 2,
          winRate: 1,
        });
      });
  });

  it('/api/v1/dota2/heroes/:heroId (GET)', () => {
    return request(app.getHttpServer())
      .get('/api/v1/dota2/heroes/1?minItemCost=3000')
      .expect(200)
      .expect((res) => {
        expect(res.body.hero.localizedName).toBe('Anti-Mage');
        expect(res.body.items).toEqual([
          expect.objectContaining({ name: 'bfury', avgPurchaseTime: 600 }),
        ]);
      });
  });

  it('/api/v1/dota2/meta/heroes (GET)', () => {
    return request(app.getHttpServer())
      .get('/api/v1/dota2/meta/heroes?source=public')
      .expect(200)
      .expect((res) => {
        expect(res.body.patch.name).toBe('7.41');
        expect(res.body.heroes[0]).toMatchObject({
          id: 1,
          matches: 2,
          winRate: 1,
          durations: { short: { matches: 0, winRate: null } },
        });
        expect(res.body.publicWindowHours).toBe(24);
      });
  });

  // there is no period filter: the window is PUBLIC_WINDOW_HOURS
  it.each(['days=8', 'bracket=herald'])(
    'rejects an invalid meta filter: %s',
    async (filter) => {
      await request(app.getHttpServer())
        .get(`/api/v1/dota2/meta/heroes?${filter}`)
        .expect(400);
    },
  );

  it('/api/v1/dota2/heroes/:heroId/matchups (GET)', () => {
    return request(app.getHttpServer())
      .get('/api/v1/dota2/heroes/1/matchups?source=public')
      .expect(200)
      .expect((res) => {
        expect(res.body.hero).toMatchObject({ id: 1, matches: 2, winRate: 1 });
        expect(res.body.enemies[0]).toMatchObject({ id: 2, matches: 2 });
      });
  });

  it('/api/v1/dota2/heroes/:heroId/item-timings (GET)', () => {
    return request(app.getHttpServer())
      .get('/api/v1/dota2/heroes/1/item-timings?minItemCost=3000')
      .expect(200)
      .expect((res) => {
        expect(res.body.matches).toBe(1);
        expect(res.body.items).toEqual([
          expect.objectContaining({ name: 'bfury', avgTime: 600 }),
        ]);
      });
  });

  it('returns 404 for the matchups of an unknown hero', () => {
    return request(app.getHttpServer())
      .get('/api/v1/dota2/heroes/999/matchups')
      .expect(404);
  });

  it('/api/v1/dota2/meta/roles (GET) without data', () => {
    return request(app.getHttpServer())
      .get('/api/v1/dota2/meta/roles?position=1')
      .expect(200)
      .expect((res) =>
        expect(res.body).toMatchObject({ available: false, heroes: [] }),
      );
  });

  it('rejects an invalid position', () => {
    return request(app.getHttpServer())
      .get('/api/v1/dota2/meta/roles?position=6')
      .expect(400);
  });

  it('/api/v1/dota2/heroes/:heroId/abilities (GET)', () => {
    return request(app.getHttpServer())
      .get('/api/v1/dota2/heroes/1/abilities')
      .expect(200)
      .expect((res) => {
        expect(res.body.skillBuild.matches).toBe(1);
        expect(res.body.skillBuild.builds[0].abilities).toHaveLength(10);
        expect(res.body.talents.tiers[0].level).toBe(15);
      });
  });

  it('/api/v1/dota2/heroes/:heroId/roles (GET) without data', () => {
    return request(app.getHttpServer())
      .get('/api/v1/dota2/heroes/1/roles')
      .expect(200)
      .expect((res) =>
        expect(res.body).toMatchObject({ available: false, positions: [] }),
      );
  });

  it('rejects invalid filters', () => {
    return request(app.getHttpServer())
      .get('/api/v1/dota2/heroes?source=ranked')
      .expect(400);
  });

  it('returns 404 for an unknown hero', () => {
    return request(app.getHttpServer())
      .get('/api/v1/dota2/heroes/999')
      .expect(404);
  });
});
