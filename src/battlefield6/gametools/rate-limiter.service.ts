import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
// no deadline: any slot
const NO_LIMIT = new Date('9999-12-31T00:00:00Z');

/**
 * Request slots shared by every process (bf6_rate_limits): the API (the
 * search of the website) and the collection job take turns, one request per
 * interval in the whole system. Each call books the next free slot in one
 * atomic UPDATE, so two processes never get the same one, and waits for it.
 * The database clock is the reference of every process.
 */
@Injectable()
export class RateLimiterService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Books the next slot of the limiter and waits until it starts. With
   * `latest`, a slot that would start after it (a long wait after a 429) is
   * not booked: false, so a run does not wait beyond its deadline.
   */
  async acquire(
    name: string,
    intervalMs: number,
    latest?: Date,
  ): Promise<boolean> {
    const interval = intervalMs / 1000;
    const rows = await this.prisma.$queryRaw<{ waitMs: number }[]>`
      INSERT INTO bf6_rate_limits AS l (name, next_slot_at)
      VALUES (${name}, clock_timestamp() + make_interval(secs => ${interval}))
      ON CONFLICT (name) DO UPDATE SET next_slot_at =
        GREATEST(l.next_slot_at, clock_timestamp())
        + make_interval(secs => ${interval})
      WHERE GREATEST(l.next_slot_at, clock_timestamp())
        <= ${latest ?? NO_LIMIT}
      RETURNING GREATEST(
        0,
        EXTRACT(EPOCH FROM (
          l.next_slot_at - make_interval(secs => ${interval})
          - clock_timestamp()
        )) * 1000
      )::float8 AS "waitMs"`;
    if (rows.length === 0) return false;
    if (rows[0].waitMs > 0) await sleep(rows[0].waitMs);
    return true;
  }

  /**
   * Pushes the next slot of every process at least waitMs ahead: after a 429,
   * the whole system backs off, not only the request that got it
   */
  async coolDown(name: string, waitMs: number): Promise<void> {
    await this.prisma.$executeRaw`
      INSERT INTO bf6_rate_limits AS l (name, next_slot_at)
      VALUES (${name}, clock_timestamp() + make_interval(secs => ${waitMs / 1000}))
      ON CONFLICT (name) DO UPDATE SET next_slot_at = GREATEST(
        l.next_slot_at,
        clock_timestamp() + make_interval(secs => ${waitMs / 1000})
      )`;
  }
}
