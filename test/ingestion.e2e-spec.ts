import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { Env } from '../src/config/env.validation.js';
import { IngestionTriggerService } from '../src/ingestion/ingestion-trigger.service.js';
import { JobStateService } from '../src/ingestion/job-state.service.js';
import { SiteCacheService } from '../src/ingestion/site-cache.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './support/app.js';
import { resetDatabase } from './support/database.js';

const TOKEN = process.env.INGESTION_TOKEN;
const RUN = '/api/v1/dota2/ingestion/run';
const STATUS = '/api/v1/dota2/ingestion/status';
const CLEAR_CACHE = '/api/v1/ingestion/clear-cache';

// the collection started by a scheduler (instead of the worker)
describe('Ingestion (e2e)', () => {
  describe('with the real services', () => {
    let app: NestExpressApplication;
    let prisma: PrismaService;

    beforeAll(async () => {
      app = await createTestApp();
      prisma = app.get(PrismaService);
    });

    beforeEach(async () => {
      await resetDatabase(prisma);
    });

    afterAll(async () => {
      await app.close();
    });

    it('rejects a request without the token', () => {
      return request(app.getHttpServer()).get(RUN).expect(401);
    });

    it('rejects a request with another token', () => {
      return request(app.getHttpServer())
        .get(RUN)
        .set('Authorization', 'Bearer wrong-token')
        .expect(401);
    });

    it('does not accept the token in the query', () => {
      return request(app.getHttpServer())
        .get(`${RUN}?token=${TOKEN}`)
        .expect(401);
    });

    it('answers 202 while another run holds the lock, starting none', async () => {
      await prisma.jobState.create({
        data: {
          name: 'ingestion',
          lockedUntil: new Date(Date.now() + 60_000),
        },
      });

      await request(app.getHttpServer())
        .get(RUN)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(202)
        .expect((res) => expect(res.body).toEqual({ status: 'running' }));
      await request(app.getHttpServer())
        .get(STATUS)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(200)
        .expect((res) =>
          expect(res.body).toEqual({ running: true, lastRun: null }),
        );
    });

    it('validates the minutes', () => {
      return request(app.getHttpServer())
        .get(`${RUN}?minutes=0`)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(400);
    });

    it.each(['15d', '337h', '0d', '3x'])(
      'rejects the period %s (1h to 14d)',
      async (period) => {
        await request(app.getHttpServer())
          .get(`${RUN}?period=${period}`)
          .set('Authorization', `Bearer ${TOKEN}`)
          .expect(400);
      },
    );

    it('has no period in the route of Battlefield 6', () => {
      return request(app.getHttpServer())
        .get('/api/v1/battlefield-6/ingestion/run?period=3d')
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(400);
    });

    it('rejects a cache clearing without the token', () => {
      return request(app.getHttpServer()).get(CLEAR_CACHE).expect(401);
    });

    it('answers 404 to a cache clearing without SITE_URL', () => {
      return request(app.getHttpServer())
        .get(CLEAR_CACHE)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(404);
    });

    it('shows the summary of the last run', async () => {
      const lastRun = { ok: true, details: 12 };
      await prisma.jobState.create({
        data: { name: 'ingestion', lastResult: lastRun, lastRunAt: new Date() },
      });

      return request(app.getHttpServer())
        .get(STATUS)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(200)
        .expect((res) => expect(res.body).toEqual({ running: false, lastRun }));
    });
  });

  describe('with a website cache that does not call the website', () => {
    let app: NestExpressApplication;
    const clear = vi.fn();

    beforeAll(async () => {
      app = await createTestApp((builder) =>
        builder.overrideProvider(SiteCacheService).useValue({ clear }),
      );
    });

    afterAll(async () => {
      await app.close();
    });

    it('clears the cache of the website', async () => {
      clear.mockResolvedValueOnce('cleared');

      await request(app.getHttpServer())
        .get(CLEAR_CACHE)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(200)
        .expect((res) => expect(res.body).toEqual({ cleared: true }));
    });

    it('answers 503 when the website does not clear it', async () => {
      clear.mockResolvedValueOnce('failed');

      await request(app.getHttpServer())
        .get(CLEAR_CACHE)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(503);
    });
  });

  describe('with a trigger that does not call external APIs', () => {
    let app: NestExpressApplication;
    const started = {
      status: 'started',
      mode: 'background',
      startedAt: '2026-10-25T12:00:00.000Z',
    };
    const start = vi.fn().mockResolvedValue(started);

    beforeAll(async () => {
      app = await createTestApp((builder) =>
        builder.overrideProvider(IngestionTriggerService).useValue({ start }),
      );
    });

    afterAll(async () => {
      await app.close();
    });

    it('starts a run for a HEAD request too (some schedulers use it)', async () => {
      start.mockClear();

      await request(app.getHttpServer())
        .head(`${RUN}?minutes=15`)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(200);

      expect(start).toHaveBeenCalledWith(
        expect.objectContaining({ game: 'dota2' }),
        { minutes: 15 },
      );
    });

    it('passes the period of STRATZ to the run', async () => {
      start.mockClear();

      await request(app.getHttpServer())
        .get(`${RUN}?period=36h`)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(200);

      expect(start).toHaveBeenCalledWith(
        expect.objectContaining({ game: 'dota2' }),
        // the period in days: 36h rounded up
        { minutes: 15, period: 2 },
      );
    });

    it('starts the collection and answers at once (200)', async () => {
      await request(app.getHttpServer())
        .get(`${RUN}?minutes=30`)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(200)
        .expect((res) => expect(res.body).toEqual(started));

      expect(start).toHaveBeenCalledWith(
        expect.objectContaining({ game: 'dota2' }),
        { minutes: 30 },
      );
    });
  });

  // the API on Cloud Run: the collection runs on another server
  describe('with the collection turned off (INGESTION_RUN_ENABLED=false)', () => {
    let app: NestExpressApplication;
    let prisma: PrismaService;

    beforeAll(async () => {
      // the settings are read once per process: the trigger gets its own
      app = await createTestApp((builder) =>
        builder.overrideProvider(IngestionTriggerService).useFactory({
          factory: (jobs: JobStateService) =>
            new IngestionTriggerService(
              jobs,
              new ConfigService({
                INGESTION_RUN_ENABLED: false,
              }) as ConfigService<Env, true>,
            ),
          inject: [JobStateService],
        }),
      );
      prisma = app.get(PrismaService);
      await resetDatabase(prisma);
    });

    afterAll(async () => {
      await app.close();
    });

    it.each([RUN, '/api/v1/battlefield-6/ingestion/run'])(
      '%s answers 404 and starts nothing',
      async (route) => {
        await request(app.getHttpServer())
          .get(route)
          .set('Authorization', `Bearer ${TOKEN}`)
          .expect(404);

        // no lock: the collection on the other server is not blocked
        expect(await prisma.jobState.count()).toBe(0);
      },
    );

    it('keeps the cache clearing, the status and the seed list working', async () => {
      // the website is not called in the tests (SITE_URL is empty)
      await request(app.getHttpServer())
        .get(CLEAR_CACHE)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(404)
        .expect((res) => expect(res.body.message).toBe('SITE_URL is not set'));
      await request(app.getHttpServer())
        .get(STATUS)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(200);
      await request(app.getHttpServer())
        .post('/api/v1/battlefield-6/ingestion/players')
        .set('Authorization', `Bearer ${TOKEN}`)
        .send({ ids: [{ id: '247598934' }] })
        .expect(200)
        .expect((res) => expect(res.body).toMatchObject({ players: 1 }));
    });
  });
});
