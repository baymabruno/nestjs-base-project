import { MatchSource } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

// below this many matches with the draft known, the ban rates are too noisy
// (e.g. right after a deploy) and count as 0: the contest rate is the pick rate
export const MIN_DRAFT_MATCHES = 50;

export interface BanRates {
  /** matches with the draft known (details fetched) in the filter */
  sample: number;
  /**
   * share of those matches in which the hero was banned (0 below
   * MIN_DRAFT_MATCHES)
   */
  of(heroId: number): number;
}

/**
 * Ban rate of each hero (hero_ban_stats over ban_sample_stats, rebuilt by the
 * worker): only the matches with details have the draft, so the rate comes
 * from them, in the same source, rank bracket and period of the statistics
 */
export async function getBanRates(
  prisma: PrismaService,
  filter: { patchId?: number; source?: MatchSource; rankBracket?: number },
): Promise<BanRates> {
  const where = {
    ...(filter.patchId !== undefined && { patchId: filter.patchId }),
    ...(filter.source && { source: filter.source }),
    ...(filter.rankBracket !== undefined && {
      rankBracket: filter.rankBracket,
    }),
  };
  const [bans, samples] = await Promise.all([
    prisma.heroBanStat.groupBy({
      by: ['heroId'],
      where,
      _sum: { bans: true },
    }),
    prisma.banSampleStat.aggregate({ where, _sum: { matches: true } }),
  ]);
  const sample = samples._sum.matches ?? 0;
  const byHero = new Map(bans.map((row) => [row.heroId, row._sum.bans ?? 0]));
  return {
    sample,
    of: (heroId) =>
      sample >= MIN_DRAFT_MATCHES ? (byHero.get(heroId) ?? 0) / sample : 0,
  };
}
