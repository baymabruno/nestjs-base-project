import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createTestPrisma,
  resetDatabase,
} from '../../test/support/database.js';
import { Env } from '../config/env.validation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { IngestionRunner } from './ingestion-runner.js';
import { IngestionTriggerService } from './ingestion-trigger.service.js';
import { JobStateService } from './job-state.service.js';

const JOB = 'projects/dota-metrics/locations/us-east1/jobs/dota-metrics-ingest';

describe('IngestionTriggerService', () => {
  let prisma: PrismaService;
  let jobs: JobStateService;
  const run = vi.fn();

  beforeAll(() => {
    prisma = createTestPrisma();
    jobs = new JobStateService(prisma);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    run.mockReset().mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const runner: IngestionRunner = { game: 'dota2', lock: 'ingestion', run };

  const createTrigger = (job?: string) =>
    new IngestionTriggerService(
      jobs,
      new ConfigService({ INGESTION_JOB: job }) as ConfigService<Env, true>,
    );

  it('runs the collection in the background of the process', async () => {
    const result = await createTrigger().start(runner, { minutes: 30 });

    expect(result).toMatchObject({ status: 'started', mode: 'background' });
    expect(run).toHaveBeenCalledWith({ minutes: 30 });
  });

  it('answers at once, without waiting for the run', async () => {
    run.mockReturnValue(new Promise(() => {}));

    await expect(
      createTrigger().start(runner, { minutes: 15 }),
    ).resolves.toMatchObject({
      mode: 'background',
    });
  });

  it('starts nothing while another run holds the lock', async () => {
    await jobs.tryLock('ingestion', 60_000);

    expect(await createTrigger(JOB).start(runner, { minutes: 15 })).toEqual({
      status: 'running',
    });
    expect(run).not.toHaveBeenCalled();
  });

  it('answers running to a second call while the job boots', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ access_token: 'cloud-token' }))
        .mockResolvedValueOnce(Response.json({ name: 'operation' })),
    );
    const trigger = createTrigger(JOB);

    expect(await trigger.start(runner, { minutes: 15 })).toMatchObject({
      status: 'started',
    });
    // the job has not taken the run lock yet
    expect(await trigger.start(runner, { minutes: 15 })).toEqual({
      status: 'running',
    });
  });

  it('starts the Cloud Run job, with the minutes', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ access_token: 'cloud-token' }))
      .mockResolvedValueOnce(Response.json({ name: 'operation' }));
    vi.stubGlobal('fetch', fetch);

    const result = await createTrigger(JOB).start(runner, { minutes: 20 });

    expect(result).toMatchObject({ status: 'started', mode: 'job' });
    expect(run).not.toHaveBeenCalled();
    expect(fetch.mock.calls[0][1]).toMatchObject({
      headers: { 'Metadata-Flavor': 'Google' },
    });
    const [url, init] = fetch.mock.calls[1];
    expect(url).toBe(`https://run.googleapis.com/v2/${JOB}:run`);
    expect(init.headers.Authorization).toBe('Bearer cloud-token');
    expect(JSON.parse(init.body)).toEqual({
      overrides: {
        containerOverrides: [
          {
            env: [
              { name: 'INGESTION_GAME', value: 'dota2' },
              { name: 'INGESTION_MINUTES', value: '20' },
            ],
          },
        ],
      },
    });
  });

  it('passes the other parameters of the game to the job', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ access_token: 'cloud-token' }))
      .mockResolvedValueOnce(Response.json({ name: 'operation' }));
    vi.stubGlobal('fetch', fetch);
    const withPeriod: IngestionRunner<{ minutes: number; period?: string }> = {
      ...runner,
      jobEnv: ({ period }): Record<string, string> =>
        period ? { STRATZ_DAYS: '3' } : {},
    };

    await createTrigger(JOB).start(withPeriod, { minutes: 15, period: '3d' });

    expect(
      JSON.parse(fetch.mock.calls[1][1].body).overrides.containerOverrides[0]
        .env,
    ).toEqual([
      { name: 'INGESTION_GAME', value: 'dota2' },
      { name: 'INGESTION_MINUTES', value: '15' },
      { name: 'STRATZ_DAYS', value: '3' },
    ]);
  });

  it('passes the whole query to a run in the background', async () => {
    await createTrigger().start(runner, { minutes: 15, period: '3d' } as never);

    expect(run).toHaveBeenCalledWith({ minutes: 15, period: '3d' });
  });

  it('keeps the lock of each game apart', async () => {
    await jobs.tryLock('ingestion', 60_000);
    const other: IngestionRunner = {
      game: 'battlefield-6',
      lock: 'other',
      run,
    };

    expect(await createTrigger().start(other, { minutes: 15 })).toMatchObject({
      status: 'started',
    });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('starts nothing where the collection is disabled', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const trigger = new IngestionTriggerService(
      jobs,
      new ConfigService({
        INGESTION_JOB: JOB,
        INGESTION_RUN_ENABLED: false,
      }) as ConfigService<Env, true>,
    );

    await expect(trigger.start(runner, { minutes: 15 })).rejects.toThrow(
      NotFoundException,
    );
    expect(run).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    // no lock taken: the collection elsewhere is not blocked
    expect(await prisma.jobState.count()).toBe(0);
  });

  it('reports a job that did not start', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ access_token: 'cloud-token' }))
        .mockResolvedValueOnce(new Response('denied', { status: 403 })),
    );

    await expect(
      createTrigger(JOB).start(runner, { minutes: 15 }),
    ).rejects.toThrow(ServiceUnavailableException);
  });
});
