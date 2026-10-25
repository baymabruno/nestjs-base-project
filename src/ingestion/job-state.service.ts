import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * State of the jobs run by the API (job_states): a lock, so a single run
 * happens at a time even with several API instances, and when each job last
 * succeeded
 */
@Injectable()
export class JobStateService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Takes the lock of the job until now + ttlMs; false when another run holds
   * it. A lock left by a crashed run expires by itself.
   */
  async tryLock(
    name: string,
    ttlMs: number,
    now = new Date(),
  ): Promise<boolean> {
    await this.prisma.jobState.createMany({
      data: [{ name }],
      skipDuplicates: true,
    });
    const { count } = await this.prisma.jobState.updateMany({
      where: {
        name,
        OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }],
      },
      data: { lockedUntil: new Date(now.getTime() + ttlMs) },
    });
    return count === 1;
  }

  async unlock(name: string): Promise<void> {
    await this.prisma.jobState.updateMany({
      where: { name },
      data: { lockedUntil: null },
    });
  }

  /** Whether the job did not succeed in the last intervalMs */
  async isDue(name: string, intervalMs: number, now = new Date()) {
    const state = await this.prisma.jobState.findUnique({ where: { name } });
    const last = state?.lastRunAt?.getTime();
    return last === undefined || now.getTime() - last >= intervalMs;
  }

  /** Whether a run holds the lock of the job now */
  async isLocked(name: string, now = new Date()): Promise<boolean> {
    const state = await this.prisma.jobState.findUnique({ where: { name } });
    return !!state?.lockedUntil && state.lockedUntil > now;
  }

  /** Stores the summary of the last run (and when it finished) */
  async saveResult(
    name: string,
    result: Prisma.InputJsonValue,
    at = new Date(),
  ): Promise<void> {
    await this.prisma.jobState.upsert({
      where: { name },
      create: { name, lastResult: result, lastRunAt: at },
      update: { lastResult: result, lastRunAt: at },
    });
  }

  /** The lock and the summary of the last run of the job */
  getState(name: string) {
    return this.prisma.jobState.findUnique({ where: { name } });
  }

  async markRun(name: string, at = new Date()): Promise<void> {
    await this.prisma.jobState.upsert({
      where: { name },
      create: { name, lastRunAt: at },
      update: { lastRunAt: at },
    });
  }
}
