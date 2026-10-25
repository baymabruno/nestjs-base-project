import {
  createTestPrisma,
  resetDatabase,
} from '../../test/support/database.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { JobStateService } from './job-state.service.js';

const now = new Date('2026-10-25T12:00:00Z');
const later = (ms: number) => new Date(now.getTime() + ms);

describe('JobStateService', () => {
  let prisma: PrismaService;
  let jobs: JobStateService;

  beforeAll(() => {
    prisma = createTestPrisma();
    jobs = new JobStateService(prisma);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('gives the lock to a single run at a time', async () => {
    expect(await jobs.tryLock('ingestion', 60_000, now)).toBe(true);
    expect(await jobs.tryLock('ingestion', 60_000, later(1000))).toBe(false);

    await jobs.unlock('ingestion');
    expect(await jobs.tryLock('ingestion', 60_000, later(2000))).toBe(true);
  });

  it('lets the lock of a crashed run expire', async () => {
    await jobs.tryLock('ingestion', 60_000, now);

    expect(await jobs.tryLock('ingestion', 60_000, later(60_000))).toBe(true);
  });

  it('runs a job again only after its interval', async () => {
    expect(await jobs.isDue('stratz', 3_600_000, now)).toBe(true);

    await jobs.markRun('stratz', now);

    expect(await jobs.isDue('stratz', 3_600_000, later(1000))).toBe(false);
    expect(await jobs.isDue('stratz', 3_600_000, later(3_600_000))).toBe(true);
  });

  it('tells whether a run holds the lock', async () => {
    expect(await jobs.isLocked('ingestion', now)).toBe(false);
    await jobs.tryLock('ingestion', 60_000, now);

    expect(await jobs.isLocked('ingestion', later(1000))).toBe(true);
    expect(await jobs.isLocked('ingestion', later(60_000))).toBe(false);
  });

  it('keeps the summary of the last run', async () => {
    await jobs.saveResult('ingestion', { ok: true }, now);
    await jobs.saveResult('ingestion', { ok: false }, later(1000));

    expect(await jobs.getState('ingestion')).toMatchObject({
      lastResult: { ok: false },
      lastRunAt: later(1000),
    });
  });
});
