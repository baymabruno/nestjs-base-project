import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { coversEnough, heroCount, weekLabel } from './coverage.js';
import { StratzClient } from './stratz.client.js';

/**
 * Items of each hero in each position (STRATZ, latest week): the minute of
 * the first purchase, boots included (hero_role_item_timings) and the starting items
 * (hero_role_starting_items)
 */
@Injectable()
export class RoleItemsService {
  private readonly logger = new Logger(RoleItemsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stratz: StratzClient,
  ) {}

  /**
   * Replaces each table, when the answer of STRATZ covers enough heroes
   * (coverage.ts); returns how many rows were stored
   */
  async sync(): Promise<number> {
    const heroes = await this.prisma.hero.findMany({ select: { id: true } });
    if (heroes.length === 0) return 0;
    const heroIds = heroes.map((hero) => hero.id);
    // the boots come in a query of their own
    // the latest week STRATZ already computed (it lags days behind)
    const week = await this.stratz.latestWeek(heroIds, 'items');
    this.logger.log(`STRATZ items of the week ${weekLabel(week)}`);
    const timings = [
      ...(await this.stratz.getRoleItemTimings(heroIds, week)),
      ...(await this.stratz.getRoleBootTimings(heroIds, week)),
    ];
    const starting = await this.stratz.getRoleStartingItems(heroIds, week);

    const [storedTimings, storedStarting] = await Promise.all([
      this.prisma.heroRoleItemTiming.findMany({
        distinct: ['heroId'],
        select: { heroId: true },
      }),
      this.prisma.heroRoleStartingItem.findMany({
        distinct: ['heroId'],
        select: { heroId: true },
      }),
    ]);
    const replaceTimings = this.covers(
      'item timings',
      timings,
      storedTimings.length,
    );
    const replaceStarting = this.covers(
      'starting items',
      starting,
      storedStarting.length,
    );

    const results = await this.prisma.$transaction([
      ...(replaceTimings
        ? [
            this.prisma.heroRoleItemTiming.deleteMany(),
            this.prisma.heroRoleItemTiming.createMany({
              data: timings,
              skipDuplicates: true,
            }),
          ]
        : []),
      ...(replaceStarting
        ? [
            this.prisma.heroRoleStartingItem.deleteMany(),
            this.prisma.heroRoleStartingItem.createMany({
              data: starting,
              skipDuplicates: true,
            }),
          ]
        : []),
    ]);
    // the counts of the createMany (every second result)
    return results
      .filter((_, index) => index % 2 === 1)
      .reduce((total, { count }) => total + count, 0);
  }

  /** Whether the rows replace the table; logs when they do not */
  private covers(table: string, rows: { heroId: number }[], stored: number) {
    const heroes = heroCount(rows);
    if (coversEnough(heroes, stored)) return true;
    this.logger.warn(
      `STRATZ ${table} kept: the answer covers ${heroes} heroes, the database ${stored}`,
    );
    return false;
  }
}
