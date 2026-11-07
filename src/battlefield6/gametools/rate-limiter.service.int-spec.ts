import {
  createTestPrisma,
  resetDatabase,
} from '../../../test/support/database.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RateLimiterService } from './rate-limiter.service.js';

const INTERVAL_MS = 300;

describe('RateLimiterService', () => {
  let prisma: PrismaService;
  let limiter: RateLimiterService;

  beforeAll(() => {
    prisma = createTestPrisma();
    limiter = new RateLimiterService(prisma);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const timed = async (job: () => Promise<unknown>) => {
    const started = Date.now();
    await job();
    return Date.now() - started;
  };

  it('lets the first request go at once', async () => {
    expect(
      await timed(() => limiter.acquire('test', INTERVAL_MS)),
    ).toBeLessThan(INTERVAL_MS);
    expect(
      await prisma.bf6RateLimit.findUnique({ where: { name: 'test' } }),
    ).not.toBeNull();
  });

  it('spaces the requests of every caller by the interval', async () => {
    const started = Date.now();
    const ends: number[] = [];
    // as if three processes asked at the same time
    await Promise.all(
      [0, 1, 2].map(async () => {
        await limiter.acquire('test', INTERVAL_MS);
        ends.push(Date.now() - started);
      }),
    );

    ends.sort((a, b) => a - b);
    expect(ends[0]).toBeLessThan(INTERVAL_MS);
    // each one got its own slot: about 0, 300 and 600 ms
    expect(ends[1]).toBeGreaterThanOrEqual(INTERVAL_MS - 50);
    expect(ends[2]).toBeGreaterThanOrEqual(2 * INTERVAL_MS - 50);
  });

  it('keeps each limiter apart', async () => {
    await limiter.acquire('one', 5000);
    expect(await timed(() => limiter.acquire('two', 5000))).toBeLessThan(500);
  });

  it('pushes the next slot of every caller after a cooldown', async () => {
    await limiter.acquire('test', INTERVAL_MS);
    await limiter.coolDown('test', 800);

    expect(
      await timed(() => limiter.acquire('test', INTERVAL_MS)),
    ).toBeGreaterThanOrEqual(700);
  });

  it('never brings a later slot forward with a short cooldown', async () => {
    await limiter.coolDown('test', 800);
    await limiter.coolDown('test', 10);

    expect(
      await timed(() => limiter.acquire('test', INTERVAL_MS)),
    ).toBeGreaterThanOrEqual(700);
  });

  it('books no slot that starts after the deadline', async () => {
    await limiter.coolDown('test', 60_000);
    const deadline = new Date(Date.now() + 1000);

    const started = Date.now();
    expect(await limiter.acquire('test', INTERVAL_MS, deadline)).toBe(false);
    // no wait, and the slot of the others is unchanged
    expect(Date.now() - started).toBeLessThan(500);
    const before = await prisma.bf6RateLimit.findUniqueOrThrow({
      where: { name: 'test' },
    });
    expect(await limiter.acquire('test', INTERVAL_MS, deadline)).toBe(false);
    expect(
      (await prisma.bf6RateLimit.findUniqueOrThrow({ where: { name: 'test' } }))
        .nextSlotAt,
    ).toEqual(before.nextSlotAt);
  });

  it('books a slot that starts before the deadline', async () => {
    expect(
      await limiter.acquire('test', INTERVAL_MS, new Date(Date.now() + 60_000)),
    ).toBe(true);
    expect(
      await limiter.acquire('test', INTERVAL_MS, new Date(Date.now() + 60_000)),
    ).toBe(true);
  });
});
