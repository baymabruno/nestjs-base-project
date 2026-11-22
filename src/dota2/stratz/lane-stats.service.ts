import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { wilsonLowerBound } from '../stats/confidence.js';
import { coversEnough, heroCount, weekLabel } from './coverage.js';
import { HeroLaneCount, StratzClient } from './stratz.client.js';

// heroes listed as partners and as opponents of each hero in each position
const LISTED = 5;
// below this, a partner or an opponent is too rare to be listed
const MIN_LANE_MATCHES = 30;

/**
 * Lane phase of each hero in each position (STRATZ), stored in
 * hero_lane_stats: how the lanes ended, and the best partners and opponents
 */
@Injectable()
export class LaneStatsService {
  private readonly logger = new Logger(LaneStatsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stratz: StratzClient,
  ) {}

  /**
   * Replaces the lane statistics with the latest STRATZ week, for the heroes
   * in the database in each position, when the answer covers enough heroes
   * (coverage.ts). Returns how many rows were stored.
   */
  async sync(now = new Date()): Promise<number> {
    const heroes = await this.prisma.hero.findMany({ select: { id: true } });
    if (heroes.length === 0) return 0;
    const ids = heroes.map((hero) => hero.id);
    // the latest week STRATZ already computed (it lags days behind)
    const week = await this.stratz.latestWeek(ids, 'lanes');
    this.logger.log(`STRATZ lanes of the week ${weekLabel(week)}`);
    const opponents = group(
      await this.stratz.getLaneOutcomes(ids, false, week),
    );
    const partners = group(await this.stratz.getLaneOutcomes(ids, true, week));

    const data = [...opponents].map(([key, rows]) => {
      const [heroId, position] = key.split(':').map(Number);
      const sum = (field: keyof HeroLaneCount) =>
        rows.reduce((total, row) => total + row[field], 0);
      return {
        heroId,
        position,
        matches: sum('matches'),
        stompWins: sum('stompWins'),
        wins: sum('wins'),
        draws: sum('draws'),
        losses: sum('losses'),
        stompLosses: sum('stompLosses'),
        // the partners the hero wins most with
        partners: best(partners.get(key) ?? [], (row) => row.matchWins),
        // the opponents the hero beats most in the lane
        strongAgainst: best(rows, (row) => row.stompWins + row.wins),
        updatedAt: now,
      };
    });

    const stored = await this.prisma.heroLaneStat.findMany({
      distinct: ['heroId'],
      select: { heroId: true },
    });
    if (!coversEnough(heroCount(data), stored.length)) {
      this.logger.warn(
        `STRATZ lanes kept: the answer covers ${heroCount(data)} heroes, the database ${stored.length}`,
      );
      return 0;
    }

    const [, { count }] = await this.prisma.$transaction([
      this.prisma.heroLaneStat.deleteMany(),
      this.prisma.heroLaneStat.createMany({ data }),
    ]);
    return count;
  }
}

/** The rows of each hero and position */
function group(rows: HeroLaneCount[]): Map<string, HeroLaneCount[]> {
  const groups = new Map<string, HeroLaneCount[]>();
  for (const row of rows) {
    const key = `${row.heroId}:${row.position}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return groups;
}

/**
 * The heroes with the best rate of `wins` over the matches, by the lower
 * bound of Wilson (a small sample does not win by chance)
 */
function best(
  rows: HeroLaneCount[],
  wins: (row: HeroLaneCount) => number,
): number[] {
  return rows
    .filter(
      (row) => row.matches >= MIN_LANE_MATCHES && row.heroId2 !== row.heroId,
    )
    .map((row) => ({
      heroId: row.heroId2,
      rate: wilsonLowerBound(wins(row), row.matches),
    }))
    .sort((a, b) => b.rate - a.rate)
    .slice(0, LISTED)
    .map((row) => row.heroId);
}
