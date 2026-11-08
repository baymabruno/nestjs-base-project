import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { GameToolsClient } from '../src/battlefield6/gametools/gametools.client.js';
import { SymggClient } from '../src/battlefield6/symgg/symgg.client.js';
import { IngestionTriggerService } from '../src/ingestion/ingestion-trigger.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './support/app.js';
import {
  fakeGameTools,
  fakeSymgg,
  m433,
  profile,
} from './support/battlefield6-fakes.js';
import { resetDatabase } from './support/database.js';

const TOKEN = process.env.INGESTION_TOKEN;
const API = '/api/v1/battlefield-6';

const jack = profile(9n, [m433({ kills: 30, timeEquipped: 1200 })], {
  userName: 'JackFrags',
});

describe('Battlefield 6 (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let gameTools: GameToolsClient;
  const start = vi.fn();

  beforeAll(async () => {
    gameTools = fakeGameTools({ byName: { JackFrags: jack } });
    // no external API: GameTools, Sym.gg and the trigger are fakes
    app = await createTestApp((builder) =>
      builder
        .overrideProvider(GameToolsClient)
        .useValue(gameTools)
        .overrideProvider(SymggClient)
        .useValue(fakeSymgg())
        .overrideProvider(IngestionTriggerService)
        .useValue({ start }),
    );
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    start.mockReset().mockResolvedValue({ status: 'running' });
  });

  afterAll(async () => {
    await app.close();
  });

  const server = () => app.getHttpServer();

  describe('weapons', () => {
    it('answers an empty meta before the first collection', () => {
      return request(server())
        .get(`${API}/weapons`)
        .expect(200)
        .expect((res) =>
          expect(res.body).toEqual({
            window: 'total',
            windowStart: null,
            windowEnd: null,
            season: null,
            specsVersion: null,
            updatedAt: null,
            lastCollectionAt: null,
            sample: { players: 0, checked: 0 },
            players: 0,
            minPlayers: 20,
            minMinutes: 300,
            weapons: [],
          }),
        );
    });

    it('accepts only the totals and the windows of 24 hours and 7 days', async () => {
      await request(server())
        .get(`${API}/weapons?window=total`)
        .expect(200)
        .expect((res) => expect(res.body.window).toBe('total'));
      await request(server()).get(`${API}/weapons?window=24h`).expect(200);
      await request(server()).get(`${API}/weapons?window=7d`).expect(200);
      await request(server()).get(`${API}/weapons?window=30d`).expect(400);
      await request(server()).get(`${API}/weapons?minMinutes=1`).expect(400);
    });

    it('answers 404 to a weapon never seen and 400 to an invalid id', async () => {
      await request(server()).get(`${API}/weapons/wp_none`).expect(404);
      await request(server()).get(`${API}/weapons/WP-NONE!`).expect(400);
    });

    it('answers the meta of each window, a weapon by the id or the slug', async () => {
      // the search brings the weapon to the catalog
      await request(server())
        .get(`${API}/players/search?name=JackFrags`)
        .expect(200);
      const end = new Date();
      await prisma.bf6WeaponMetaSummary.create({
        data: {
          window: 'DAY',
          weaponId: 'wp_ar_m433',
          windowStart: new Date(end.getTime() - 24 * 3600 * 1000),
          windowEnd: end,
          players: 25,
          samplePlayers: 50,
          minutes: 400,
          kills: 200,
          headshotKills: 40,
          shotsFired: 2000n,
          shotsHit: 500n,
          damage: 40_000n,
          pickRate: 0.5,
          usageRate: 0.3,
          kpm: 0.5,
          adjustedKpm: 0.45,
          accuracy: 0.25,
          headshotRate: 0.2,
          significant: true,
          score: 99,
          tier: 'S',
          computedAt: end,
        },
      });

      await request(server())
        .get(`${API}/weapons?window=24h`)
        .expect(200)
        .expect((res) => {
          expect(res.body.players).toBe(50);
          expect(res.body.weapons).toMatchObject([
            {
              id: 'wp_ar_m433',
              slug: 'm433',
              score: 99,
              tier: 'S',
              minutes: 400,
            },
          ]);
        });
      await request(server())
        .get(`${API}/weapons`)
        .expect(200)
        .expect((res) => expect(res.body.weapons).toEqual([]));
      for (const id of ['wp_ar_m433', 'm433']) {
        await request(server())
          .get(`${API}/weapons/${id}?window=24h`)
          .expect(200)
          .expect((res) =>
            expect(res.body).toMatchObject({
              name: 'M433',
              weapon: { id: 'wp_ar_m433', kills: 200 },
            }),
          );
      }
    });
  });

  describe('players', () => {
    it('finds a player by the name and stores it in the sample', async () => {
      await request(server())
        .get(`${API}/players/search?name=JackFrags&platform=pc`)
        .expect(200)
        .expect((res) =>
          expect(res.body).toMatchObject({ id: '9', name: 'JackFrags' }),
        );

      await request(server())
        .get(`${API}/players/9`)
        .expect(200)
        .expect((res) => {
          expect(res.body.player).toMatchObject({ id: '9', tier: 'DAILY' });
          // the first check is the baseline: no changes yet
          expect(res.body.recent).toEqual([]);
          expect(res.body.total).toMatchObject([
            { id: 'wp_ar_m433', kills: 30, minutes: 20 },
          ]);
        });
      expect(
        await prisma.bf6Player.findUnique({ where: { id: 9n } }),
      ).toMatchObject({ source: 'SEARCH' });
    });

    it('answers 404 to a name without a player', () => {
      return request(server())
        .get(`${API}/players/search?name=nobody`)
        .expect(404);
    });

    it('validates the search', async () => {
      await request(server()).get(`${API}/players/search`).expect(400);
      await request(server()).get(`${API}/players/search?name=x`).expect(400);
      await request(server())
        .get(`${API}/players/search?name=JackFrags&platform=switch`)
        .expect(400);
    });

    it('answers 404 to a player outside the sample and 400 to an invalid id', async () => {
      await request(server()).get(`${API}/players/123`).expect(404);
      await request(server()).get(`${API}/players/abc`).expect(400);
    });
  });

  describe('ingestion', () => {
    it.each([
      ['get', '/ingestion/run'],
      ['get', '/ingestion/status'],
      ['post', '/ingestion/players'],
    ] as const)('%s %s requires the token', async (method, path) => {
      await request(server())[method](`${API}${path}`).expect(401);
    });

    it('starts the collection of Battlefield 6', async () => {
      start.mockResolvedValueOnce({
        status: 'started',
        mode: 'background',
        startedAt: '2026-11-07T12:00:00.000Z',
      });

      await request(server())
        .get(`${API}/ingestion/run`)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(200);

      expect(start).toHaveBeenCalledWith(
        expect.objectContaining({
          game: 'battlefield-6',
          lock: 'battlefield-6',
        }),
        { minutes: 15 },
      );
    });

    it('answers 202 while a run is in progress', () => {
      return request(server())
        .get(`${API}/ingestion/run`)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(202)
        .expect((res) => expect(res.body).toEqual({ status: 'running' }));
    });

    it('shows the summary of the last run', async () => {
      const lastRun = { ok: true, season: 'Season5' };
      await prisma.jobState.create({
        data: {
          name: 'battlefield-6',
          lastResult: lastRun,
          lastRunAt: new Date(),
        },
      });

      await request(server())
        .get(`${API}/ingestion/status`)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(200)
        .expect((res) => expect(res.body).toEqual({ running: false, lastRun }));
    });

    it('queues the seed list for the next runs', async () => {
      await request(server())
        .post(`${API}/ingestion/players`)
        .set('Authorization', `Bearer ${TOKEN}`)
        .send({
          ids: [{ id: '3', nucleusId: '30' }],
          names: ['JackFrags', 'nobody'],
          prefixes: ['ghost'],
          platform: 'psn',
        })
        .expect(200)
        .expect((res) =>
          expect(res.body).toEqual({ players: 1, names: 2, prefixes: 1 }),
        );

      expect(
        await prisma.bf6Player.findMany({
          select: {
            id: true,
            nucleusId: true,
            platform: true,
            source: true,
            priorityTier: true,
          },
        }),
      ).toEqual([
        {
          id: 3n,
          nucleusId: 30n,
          platform: 'PSN',
          source: 'SEED',
          priorityTier: 'NEW',
        },
      ]);
      expect(
        await prisma.bf6DiscoveryTask.count({ where: { status: 'PENDING' } }),
      ).toBe(3);
      // nothing is looked up now: the lookups wait for the runs
      expect(gameTools.findPlayer).not.toHaveBeenCalledWith('nobody', 'psn');
    });

    it('validates the seed list', async () => {
      const post = (body: object) =>
        request(server())
          .post(`${API}/ingestion/players`)
          .set('Authorization', `Bearer ${TOKEN}`)
          .send(body);

      await post({ ids: [{ id: 'abc' }] }).expect(400);
      await post({ prefixes: ['abc'] }).expect(400);
      await post({ platform: 'switch' }).expect(400);
      await post({ other: true }).expect(400);
    });
  });

  it('keeps Dota 2 under its own prefix', async () => {
    await request(server()).get('/api/v1/dota2/heroes').expect(200);
    await request(server()).get('/api/v1/meta').expect(404);
    await request(server()).get('/api/v1/ingestion/run').expect(404);
  });
});
