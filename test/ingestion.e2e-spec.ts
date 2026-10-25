import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { IngestionRunService } from '../src/ingestion/ingestion-run.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './support/app.js';
import { resetDatabase } from './support/database.js';

const TOKEN = process.env.INGESTION_TOKEN;
const ROUTE = '/api/v1/ingestion/run';

const summary = {
  ok: true,
  startedAt: '2026-10-25T12:00:00.000Z',
  durationMs: 1200,
  gameData: false,
  deleted: 3,
  proMatches: 1,
  publicMatches: 40,
  stratz: null,
  details: 12,
  stats: true,
  errors: {},
};

// the collection run by a scheduler (instead of the worker)
describe('Ingestion (e2e)', () => {
  describe('with the real run', () => {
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
      return request(app.getHttpServer()).post(ROUTE).expect(401);
    });

    it('rejects a request with another token', () => {
      return request(app.getHttpServer())
        .post(ROUTE)
        .set('Authorization', 'Bearer wrong-token')
        .expect(401);
    });

    it('answers 409 while another run holds the lock', async () => {
      await prisma.jobState.create({
        data: {
          name: 'ingestion',
          lockedUntil: new Date(Date.now() + 60_000),
        },
      });

      return request(app.getHttpServer())
        .post(ROUTE)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(409);
    });

    it('validates the minutes', () => {
      return request(app.getHttpServer())
        .post(`${ROUTE}?minutes=0`)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(400);
    });
  });

  describe('with a run that does not call external APIs', () => {
    let app: NestExpressApplication;
    const run = vi.fn().mockResolvedValue(summary);

    beforeAll(async () => {
      app = await createTestApp((builder) =>
        builder.overrideProvider(IngestionRunService).useValue({ run }),
      );
    });

    afterAll(async () => {
      await app.close();
    });

    it('runs the collection and returns its summary', async () => {
      await request(app.getHttpServer())
        .post(`${ROUTE}?minutes=30`)
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(200)
        .expect((res) => expect(res.body).toEqual(summary));

      expect(run).toHaveBeenCalledWith({ minutes: 30 });
    });
  });
});
