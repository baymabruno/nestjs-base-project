import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { GameToolsClient } from '../gametools/gametools.client.js';

// the regular seasons ("Season4"), not the ranked ones ("CompetitiveSeason4")
const SEASON = /^Season(\d+)$/;

export interface Season {
  name: string;
  number: number;
  startedAt: Date;
}

/**
 * Seasons of the game (bf6_seasons). GameTools lists only the seasons that
 * ended: the current one is the next number, started at the end of the
 * last one.
 */
@Injectable()
export class SeasonsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gameTools: GameToolsClient,
  ) {}

  /** Replaces the seasons with the GameTools list; returns the current one */
  async sync(): Promise<Season> {
    const { seasons } = await this.gameTools.getPastSeasons();
    const ended = seasons
      .map((season) => ({
        match: SEASON.exec(season.name),
        startedAt: new Date(season.validUntil.start.seconds * 1000),
        endedAt: new Date(season.validUntil.end.seconds * 1000),
      }))
      .filter((season) => season.match)
      .map(({ match, startedAt, endedAt }) => ({
        name: match![0],
        number: Number(match![1]),
        startedAt,
        endedAt,
      }))
      .sort((a, b) => a.number - b.number);
    if (ended.length === 0) throw new Error('GameTools listed no seasons');

    const last = ended[ended.length - 1];
    const current: Season = {
      name: `Season${last.number + 1}`,
      number: last.number + 1,
      startedAt: last.endedAt,
    };
    await this.prisma.$transaction([
      this.prisma.bf6Season.deleteMany(),
      this.prisma.bf6Season.createMany({
        data: [...ended, { ...current, endedAt: null }],
      }),
    ]);
    return current;
  }

  /** The current season stored by the last sync; null before the first one */
  current(): Promise<Season | null> {
    return this.prisma.bf6Season.findFirst({
      where: { endedAt: null },
      select: { name: true, number: true, startedAt: true },
    });
  }
}
