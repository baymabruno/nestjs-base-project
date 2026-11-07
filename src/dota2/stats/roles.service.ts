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
  Roles,
  RolesQuery,
} from './schemas/stats.schemas.js';

const RANK_BRACKETS = { divine: 7, immortal: 8 } as const;

const round = (value: number) => Math.round(value * 10000) / 10000;
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const POSITIONS = [1, 2, 3, 4, 5] as const;
const totals = (matches: number, wins: number) => ({
  matches,
  wins,
  winRate: matches > 0 ? round(wins / matches) : null,
});

/**
 * Heroes by role (position 1 to 5) from the STRATZ data of the latest day
 * (STRATZ has whole days only), with a score and a tier (see score.ts). A
 * day before the current patch is not used, so two patches are never mixed.
 */
@Injectable()
export class RolesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Latest day with data, or null when there is none of the current patch */
  private async latestDay(now: Date): Promise<Date | null> {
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
    if (patch && isoDay(latest.day) < isoDay(patch.releasedAt)) return null;
    return latest.day;
  }

  async getHeroes(
    { position, bracket, minMatches }: RolesQuery,
    now = new Date(),
  ): Promise<Roles> {
    const day = await this.latestDay(now);
    if (!day) return { available: false, day: null, matches: 0, heroes: [] };

    const where: Prisma.HeroPositionDailyStatWhereInput = {
      day,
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

    return {
      available: true,
      day: isoDay(day),
      matches: Math.round(matches),
      // stretched among the heroes of the role, as Dota2ProTracker does
      heroes: scoreHeroes(stats, { relative: true }),
    };
  }

  /**
   * A hero in each role: matches and win rate in every position, the share of
   * the matches of the hero and the score in the role (the same ranking of
   * getHeroes, among every hero of the role)
   */
  async getHeroRoles(
    heroId: number,
    { bracket }: HeroRolesQuery,
    now = new Date(),
  ): Promise<HeroRoles> {
    const hero = await this.prisma.hero.findUnique({ where: { id: heroId } });
    if (!hero) throw new NotFoundException(`Hero ${heroId} not found`);

    const rankings = await Promise.all(
      POSITIONS.map((position) =>
        this.getHeroes(
          { position, bracket, minMatches: MIN_ROLE_MATCHES },
          now,
        ),
      ),
    );
    const [{ available, day }] = rankings;
    if (!available || !day) {
      return {
        available: false,
        day: null,
        all: totals(0, 0),
        positions: [],
        mostPlayed: null,
      };
    }

    const rows = await this.prisma.heroPositionDailyStat.groupBy({
      by: ['position'],
      where: {
        heroId,
        day: new Date(day),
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
      day,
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
