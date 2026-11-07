import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { StratzClient } from './stratz.client.js';

// the hours of the statistics: the same period of the public matches
const WINDOW_HOURS = 24;
const HOUR_MS = 60 * 60 * 1000;

/** Hero statistics by position (STRATZ), stored in hero_position_daily_stats */
@Injectable()
export class PositionStatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stratz: StratzClient,
  ) {}

  get isConfigured(): boolean {
    return this.stratz.isConfigured;
  }

  /**
   * Replaces the statistics with the sum of the last 24 complete hours of
   * STRATZ, stored as the day the period ends (the daily totals of STRATZ
   * stopped being updated). Returns how many rows were stored; without hours,
   * keeps the previous ones.
   */
  async sync(now = new Date()): Promise<number> {
    // one hour more than the period: the latest may be the current hour,
    // still filling up
    const rows = (
      await this.stratz.getHeroPositionHours(WINDOW_HOURS + 1)
    ).filter((row) => row.hour.getTime() + HOUR_MS <= now.getTime());
    if (rows.length === 0) return 0;
    // the 24 hours up to the latest complete one (an hour STRATZ skipped
    // does not bring an older one in)
    const latest = Math.max(...rows.map((row) => row.hour.getTime()));
    const inWindow = (hour: Date) =>
      hour.getTime() > latest - WINDOW_HOURS * HOUR_MS;
    const day = new Date(latest + HOUR_MS);

    const totals = new Map<
      string,
      {
        position: number;
        rankBracket: number;
        heroId: number;
        matches: number;
        wins: number;
      }
    >();
    for (const row of rows) {
      if (!inWindow(row.hour)) continue;
      const key = `${row.position}:${row.rankBracket}:${row.heroId}`;
      const total = totals.get(key) ?? {
        position: row.position,
        rankBracket: row.rankBracket,
        heroId: row.heroId,
        matches: 0,
        wins: 0,
      };
      total.matches += row.matches;
      total.wins += row.wins;
      totals.set(key, total);
    }

    const [, { count }] = await this.prisma.$transaction([
      this.prisma.heroPositionDailyStat.deleteMany(),
      this.prisma.heroPositionDailyStat.createMany({
        data: [...totals.values()].map((total) => ({ ...total, day })),
      }),
    ]);
    return count;
  }
}
