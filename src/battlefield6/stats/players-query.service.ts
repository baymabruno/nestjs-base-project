import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  Bf6PlayerSource,
  type Bf6Player,
  type Bf6Weapon,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { DiscoveryService } from '../collection/discovery.service.js';
import { PlayersService } from '../collection/players.service.js';
import { platformOf } from '../collection/refresh-policy.js';
import {
  GameToolsRateLimitError,
  GameToolsUnavailableError,
} from '../gametools/gametools.client.js';
import type { WeaponTotals } from '../collection/refresh-policy.js';
import { weaponSlug } from '../weapons.js';
import type {
  Battlefield6Player,
  Battlefield6PlayerDetails,
  PlayerSearchQuery,
  PlayerWeapon,
} from './stats.schemas.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const round = (value: number, digits = 4) =>
  Math.round(value * 10 ** digits) / 10 ** digits;

/** kills, headshot kills, shots fired, shots hit, seconds */
type Numbers = [number, number, number, number, number];

/** The player search of the website and the page of a player */
@Injectable()
export class PlayersQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly players: PlayersService,
    private readonly discovery: DiscoveryService,
  ) {}

  /**
   * Finds a player by the exact name: a new player enters the sample (the
   * on-demand source), with the profile stored as the first check. 404 when
   * no player has the name. When GameTools refuses or fails, the name goes to
   * the discovery queue (looked up by the next collection) and the answer is
   * 503: every player searched enters the sample.
   */
  async search(
    { name, platform }: PlayerSearchQuery,
    now = new Date(),
  ): Promise<Battlefield6Player> {
    let found: Awaited<ReturnType<PlayersService['findByName']>>;
    try {
      found = await this.players.findByName(
        name,
        platform,
        Bf6PlayerSource.SEARCH,
        now,
      );
    } catch (error) {
      if (
        !(error instanceof GameToolsRateLimitError) &&
        !(error instanceof GameToolsUnavailableError)
      ) {
        throw error;
      }
      await this.discovery.addNames(
        [name],
        platformOf(platform),
        now,
        Bf6PlayerSource.SEARCH,
      );
      throw new ServiceUnavailableException(
        'GameTools did not answer: the name was queued for the next collection',
      );
    }
    if (!found) throw new NotFoundException('Player not found');
    const player = await this.prisma.bf6Player.findUniqueOrThrow({
      where: { id: found.id },
    });
    // the name searched when GameTools does not return it
    return toPlayer({ ...player, name: player.name ?? name });
  }

  /**
   * A player of the sample: the weapons of the last 7 days (the changes
   * between the checks) and the totals of the profile
   */
  async getPlayer(
    playerId: bigint,
    now = new Date(),
  ): Promise<Battlefield6PlayerDetails> {
    const player = await this.prisma.bf6Player.findUnique({
      where: { id: playerId },
    });
    if (!player) throw new NotFoundException('Player not found');

    const recentRows = await this.prisma.bf6PlayerWeaponSnapshot.groupBy({
      by: ['weaponId'],
      where: {
        playerId,
        takenAt: { gt: new Date(now.getTime() - 7 * DAY_MS) },
      },
      _sum: {
        dKills: true,
        dHeadshots: true,
        dShotsFired: true,
        dShotsHit: true,
        dSeconds: true,
      },
    });
    const recent = new Map<string, Numbers>(
      recentRows.map((row) => [
        row.weaponId,
        [
          row._sum.dKills ?? 0,
          row._sum.dHeadshots ?? 0,
          row._sum.dShotsFired ?? 0,
          row._sum.dShotsHit ?? 0,
          row._sum.dSeconds ?? 0,
        ],
      ]),
    );
    const total = new Map<string, Numbers>(
      Object.entries(
        (player.weaponTotals as Record<string, WeaponTotals> | null) ?? {},
      ).map(([id, values]) => [id, values.slice(0, 5) as Numbers]),
    );
    const catalog = new Map(
      (
        await this.prisma.bf6Weapon.findMany({
          where: {
            id: { in: [...new Set([...recent.keys(), ...total.keys()])] },
          },
        })
      ).map((weapon) => [weapon.id, weapon]),
    );

    return {
      player: toPlayer(player),
      recent: toWeapons(recent, catalog),
      total: toWeapons(total, catalog),
    };
  }
}

function toPlayer(player: Bf6Player): Battlefield6Player {
  return {
    id: player.id.toString(),
    name: player.name,
    platform: player.platform,
    tier: player.priorityTier,
    lastCheckedAt: player.lastCheckedAt?.toISOString() ?? null,
    lastActiveAt: player.lastActiveAt?.toISOString() ?? null,
  };
}

/** The weapons used (some time equipped), most used first */
function toWeapons(
  numbers: Map<string, Numbers>,
  catalog: Map<string, Bf6Weapon>,
): PlayerWeapon[] {
  return [...numbers]
    .filter(([id, [, , , , seconds]]) => seconds > 0 && catalog.has(id))
    .sort(([, a], [, b]) => b[4] - a[4])
    .map(([id, [kills, headshots, fired, hit, seconds]]) => {
      const weapon = catalog.get(id)!;
      const minutes = seconds / 60;
      return {
        id,
        slug: weaponSlug(weapon.name),
        name: weapon.name,
        type: weapon.type,
        image: weapon.image,
        minutes: Math.round(minutes),
        kills,
        kpm: round(kills / minutes, 3),
        accuracy: fired > 0 ? round(hit / fired) : null,
        headshotRate: kills > 0 ? round(headshots / kills) : null,
      };
    });
}
