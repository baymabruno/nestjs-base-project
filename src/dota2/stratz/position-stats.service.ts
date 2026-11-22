import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { StratzClient } from './stratz.client.js';

// days kept: the longest period of the meta page (1, 7 or 14 days)
export const POSITION_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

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
   * Stores the complete days of STRATZ (the daily totals; today, still
   * filling up, is left out): each day it sends replaces the stored one, the
   * other days are kept (a run with fewer days loses nothing), and the days
   * older than POSITION_DAYS before the latest one are deleted. Returns how
   * many rows were stored; without days, keeps everything.
   */
  async sync(now = new Date()): Promise<number> {
    // one day more than kept: the latest may be today
    const rows = (
      await this.stratz.getHeroPositionDays(POSITION_DAYS + 1)
    ).filter((row) => row.day.getTime() + DAY_MS <= now.getTime());
    if (rows.length === 0) return 0;

    // a stored day not complete yet (e.g. the 24 hours the older sync stored
    // under the day they ended) never counts and is deleted below
    const today = new Date(now.getTime() - DAY_MS);
    const stored = await this.prisma.heroPositionDailyStat.findFirst({
      where: { day: { lte: today } },
      orderBy: { day: 'desc' },
      select: { day: true },
    });
    const latest = Math.max(
      ...rows.map((row) => row.day.getTime()),
      stored?.day.getTime() ?? 0,
    );
    const oldest = new Date(latest - (POSITION_DAYS - 1) * DAY_MS);
    const kept = rows.filter((row) => row.day >= oldest);
    const days = [...new Set(kept.map((row) => row.day.getTime()))].map(
      (time) => new Date(time),
    );

    const [, , { count }] = await this.prisma.$transaction([
      // the days out of the period or not complete, and the days STRATZ
      // sent again
      this.prisma.heroPositionDailyStat.deleteMany({
        where: { OR: [{ day: { lt: oldest } }, { day: { gt: today } }] },
      }),
      this.prisma.heroPositionDailyStat.deleteMany({
        where: { day: { in: days } },
      }),
      this.prisma.heroPositionDailyStat.createMany({
        data: kept.map(
          ({ day, position, rankBracket, heroId, matches, wins }) => ({
            day,
            position,
            rankBracket,
            heroId,
            matches,
            wins,
          }),
        ),
        // protects the sync if STRATZ ever repeats a row
        skipDuplicates: true,
      }),
    ]);
    return count;
  }
}
