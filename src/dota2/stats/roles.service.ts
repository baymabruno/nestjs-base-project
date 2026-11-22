import { Injectable, NotFoundException } from '@nestjs/common';
import { MatchSource, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { getBanRates } from './ban-rates.js';
import { wilsonLowerBound } from './confidence.js';
import { scoreHeroes } from './score.js';
import {
  HeroRoles,
  HeroRolesQuery,
  MIN_ROLE_MATCHES,
  ROLE_PERIOD_DAYS,
  type RolePeriod,
  Roles,
  RolesQuery,
} from './schemas/stats.schemas.js';

const RANK_BRACKETS = { divine: 7, immortal: 8 } as const;
const DAY_MS = 24 * 60 * 60 * 1000;

const round = (value: number) => Math.round(value * 10000) / 10000;
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const POSITIONS = [1, 2, 3, 4, 5] as const;
const totals = (matches: number, wins: number) => ({
  matches,
  wins,
  winRate: matches > 0 ? round(wins / matches) : null,
});

/**
 * Heroes by role (position 1 to 5) from the STRATZ data of a period: the
 * latest complete day, or the sum of the latest 7 or 14 days (STRATZ has
 * whole days only), with a score and a tier (see score.ts). The periods may
 * hold days of the previous patch (includesPreviousPatch); a latest day
 * before the current patch means stale data, and nothing is shown.
 */
@Injectable()
export class RolesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The days of the period: from the latest day with data back to the first
   * one stored in the period; null when the latest day ended before the
   * current patch (stale data). The day the patch came out holds hours of
   * the previous one, so it counts as a day of the previous patch too.
   */
  private async periodRange(period: RolePeriod, now: Date) {
    const [latest, patch] = await Promise.all([
      this.prisma.heroPositionDailyStat.findFirst({
        orderBy: { day: 'desc' },
        select: { day: true },
      }),
      this.prisma.patch.findFirst({
        where: { releasedAt: { lte: now } },
        orderBy: { releasedAt: 'desc' },
      }),
    ]);
    if (!latest) return null;
    const release = patch?.releasedAt.getTime();
    if (release && latest.day.getTime() + DAY_MS <= release) return null;

    const start = new Date(
      latest.day.getTime() - (ROLE_PERIOD_DAYS[period] - 1) * DAY_MS,
    );
    const first = await this.prisma.heroPositionDailyStat.findFirst({
      where: { day: { gte: start } },
      orderBy: { day: 'asc' },
      select: { day: true },
    });
    const from = first?.day ?? latest.day;
    return {
      from,
      to: latest.day,
      includesPreviousPatch: !!release && from.getTime() < release,
    };
  }

  async getHeroes(
    { position, bracket, minMatches, period }: RolesQuery,
    now = new Date(),
    // the range of the period, when the caller already has it
    range?: Awaited<ReturnType<RolesService['periodRange']>>,
  ): Promise<Roles> {
    const days =
      range === undefined ? await this.periodRange(period, now) : range;
    if (!days) {
      return {
        available: false,
        period,
        day: null,
        from: null,
        includesPreviousPatch: false,
        matches: 0,
        heroes: [],
      };
    }

    const where: Prisma.HeroPositionDailyStatWhereInput = {
      day: { gte: days.from, lte: days.to },
      ...(position && { position }),
      ...(bracket && { rankBracket: RANK_BRACKETS[bracket] }),
    };
    const [rows, allRoles, heroes, banRates] = await Promise.all([
      this.prisma.heroPositionDailyStat.groupBy({
        by: ['heroId'],
        where,
        _sum: { matches: true, wins: true },
      }),
      // every role of each hero: the share of its picks in this role
      this.prisma.heroPositionDailyStat.groupBy({
        by: ['heroId'],
        where: { ...where, position: undefined },
        _sum: { matches: true },
      }),
      this.prisma.hero.findMany({
        select: { id: true, name: true, localizedName: true },
      }),
      // bans are not by role: those of the collected public matches (the
      // statistics keep only the current patch)
      getBanRates(this.prisma, {
        source: MatchSource.PUBLIC,
        rankBracket: bracket && RANK_BRACKETS[bracket],
      }),
    ]);
    const picksOf = new Map(
      allRoles.map((row) => [row.heroId, row._sum.matches ?? 0]),
    );

    // each match has 2 players in a position, or 10 in all of them
    const playersPerMatch = position ? 2 : 10;
    const matches =
      rows.reduce((sum, row) => sum + (row._sum.matches ?? 0), 0) /
      playersPerMatch;
    const heroById = new Map(heroes.map((hero) => [hero.id, hero]));

    const stats = rows.flatMap((row) => {
      const hero = heroById.get(row.heroId);
      const heroMatches = row._sum.matches ?? 0;
      const wins = row._sum.wins ?? 0;
      if (!hero || heroMatches < minMatches) return [];
      const pickRate = heroMatches / matches;
      // draft priority in the role, as Dota2ProTracker estimates it: the bans
      // of the hero in the role's share of its picks
      const share = heroMatches / (picksOf.get(row.heroId) || heroMatches);
      const contestRate = pickRate + banRates.of(row.heroId) * share;
      return [
        {
          ...hero,
          matches: heroMatches,
          wins,
          winRate: round(wins / heroMatches),
          winRateLow: round(wilsonLowerBound(wins, heroMatches)),
          pickRate: round(pickRate),
          contestRate: round(Math.min(1, contestRate)),
        },
      ];
    });

    // the score is stretched among the heroes of the role with more than 100
    // matches, as Dota2ProTracker does; a lower minMatches lists the others
    // too, after them, without a score (too few matches to rank)
    const ranked = stats.filter((hero) => hero.matches >= MIN_ROLE_MATCHES);
    const unranked = stats
      .filter((hero) => hero.matches < MIN_ROLE_MATCHES)
      .sort((a, b) => b.matches - a.matches)
      .map((hero) => ({ ...hero, score: null, tier: null }));
    return {
      available: true,
      period,
      day: isoDay(days.to),
      from: isoDay(days.from),
      includesPreviousPatch: days.includesPreviousPatch,
      matches: Math.round(matches),
      heroes: [...scoreHeroes(ranked, { relative: true }), ...unranked],
    };
  }

  /**
   * A hero in each role: matches and win rate in every position, the share of
   * the matches of the hero and the score in the role (the same ranking of
   * getHeroes, among every hero of the role)
   */
  async getHeroRoles(
    heroId: number,
    { bracket, period }: HeroRolesQuery,
    now = new Date(),
  ): Promise<HeroRoles> {
    const hero = await this.prisma.hero.findUnique({ where: { id: heroId } });
    if (!hero) throw new NotFoundException(`Hero ${heroId} not found`);

    // one range for the 5 rankings and the totals of the hero
    const range = await this.periodRange(period, now);
    const rankings = await Promise.all(
      POSITIONS.map((position) =>
        this.getHeroes(
          { position, bracket, period, minMatches: MIN_ROLE_MATCHES },
          now,
          range,
        ),
      ),
    );
    if (!range) {
      return {
        available: false,
        period,
        day: null,
        from: null,
        includesPreviousPatch: false,
        all: totals(0, 0),
        positions: [],
        mostPlayed: null,
      };
    }

    const rows = await this.prisma.heroPositionDailyStat.groupBy({
      by: ['position'],
      where: {
        heroId,
        day: { gte: range.from, lte: range.to },
        ...(bracket && { rankBracket: RANK_BRACKETS[bracket] }),
      },
      _sum: { matches: true, wins: true },
    });
    const byPosition = new Map(rows.map((row) => [row.position, row._sum]));
    const lanes = await this.lanesOf(heroId);
    const all = rows.reduce(
      (sum, row) => ({
        matches: sum.matches + (row._sum.matches ?? 0),
        wins: sum.wins + (row._sum.wins ?? 0),
      }),
      { matches: 0, wins: 0 },
    );

    const positions = POSITIONS.map((position, index) => {
      const row = byPosition.get(position);
      const ranking = rankings[index];
      const place = ranking.heroes.findIndex((hero) => hero.id === heroId);
      const ranked = ranking.heroes[place];
      const matches = row?.matches ?? 0;
      const wins = row?.wins ?? 0;
      return {
        position,
        ...totals(matches, wins),
        share: all.matches > 0 ? round(matches / all.matches) : 0,
        winRateLow: matches > 0 ? round(wilsonLowerBound(wins, matches)) : null,
        pickRate: ranking.matches > 0 ? round(matches / ranking.matches) : 0,
        rank: ranked ? place + 1 : null,
        rankedHeroes: ranking.heroes.length,
        score: ranked?.score ?? null,
        tier: ranked?.tier ?? null,
        lane: lanes.get(position) ?? null,
      };
    });
    const mostPlayed = [...positions].sort((a, b) => b.matches - a.matches)[0];

    return {
      available: true,
      period,
      day: isoDay(range.to),
      from: isoDay(range.from),
      includesPreviousPatch: range.includesPreviousPatch,
      all: totals(all.matches, all.wins),
      positions,
      mostPlayed: mostPlayed.matches > 0 ? mostPlayed.position : null,
    };
  }

  /**
   * The lane phase of the hero in each position (STRATZ): the share of each
   * result and the heroes of its partners and best matchups
   */
  private async lanesOf(heroId: number) {
    const rows = await this.prisma.heroLaneStat.findMany({ where: { heroId } });
    const ids = [
      ...new Set(
        rows.flatMap((row) => [...row.partners, ...row.strongAgainst]),
      ),
    ];
    const heroes = new Map(
      (
        await this.prisma.hero.findMany({
          where: { id: { in: ids } },
          select: { id: true, name: true, localizedName: true },
        })
      ).map((hero) => [hero.id, hero]),
    );
    const heroesOf = (list: number[]) =>
      list.flatMap((id) => {
        const hero = heroes.get(id);
        return hero ? [hero] : [];
      });
    const share = (count: number, matches: number) => round(count / matches);
    return new Map(
      rows
        .filter((row) => row.matches > 0)
        .map((row) => [
          row.position,
          {
            matches: row.matches,
            stompWin: share(row.stompWins, row.matches),
            win: share(row.wins, row.matches),
            draw: share(row.draws, row.matches),
            loss: share(row.losses, row.matches),
            stompLoss: share(row.stompLosses, row.matches),
            partners: heroesOf(row.partners),
            strongAgainst: heroesOf(row.strongAgainst),
          },
        ]),
    );
  }
}
