import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from '../../config/env.validation.js';
import {
  Bf6Platform,
  Bf6PlayerSource,
  Bf6PriorityTier,
  Prisma,
  type Bf6Player,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  GameToolsClient,
  GameToolsRateLimitError,
  GameToolsUnavailableError,
  type Platform,
} from '../gametools/gametools.client.js';
import type { PlayerProfile } from '../gametools/gametools.schemas.js';
import { matchName } from '../weapons.js';
import {
  platformOf,
  scheduleAfterCheck,
  scheduleAfterNotFound,
  weaponChanges,
  type WeaponTotals,
} from './refresh-policy.js';

const HOUR_MS = 60 * 60 * 1000;
// players read from the queue at a time
const BATCH = 50;
// an API error (not a missing player) checks the player again in an hour
const RETRY_AFTER_ERROR_MS = HOUR_MS;

export interface PlayerRef {
  id: bigint;
  nucleusId?: bigint | null;
  platform: Bf6Platform;
  name?: string | null;
}

export interface RefreshResult {
  /** profiles checked */
  checked: number;
  /** checks whose kills had changed (the daily tier) */
  active: number;
  /** players not found or whose request failed */
  failed: number;
}

/**
 * The sample of players (bf6_players) and the refresh queue: the players due
 * (next_check_at), by tier. Each check stores the weapons whose totals
 * changed since the previous one (bf6_player_weapon_snapshots) and schedules
 * the next check by the activity of the player (refresh-policy.ts).
 */
@Injectable()
export class PlayersService {
  private readonly logger = new Logger(PlayersService.name);
  private readonly dailyMs: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly gameTools: GameToolsClient,
    config: ConfigService<Env, true>,
  ) {
    this.dailyMs = config.get('BF6_REFRESH_HOURS', { infer: true }) * HOUR_MS;
  }

  /**
   * Adds the players not in the sample yet, to the head of the refresh queue
   * (tier NEW): the weapons come with their first check. Returns how many
   * were new.
   */
  async enqueue(
    players: PlayerRef[],
    source: Bf6PlayerSource,
    now = new Date(),
  ): Promise<number> {
    if (players.length === 0) return 0;
    const { count } = await this.prisma.bf6Player.createMany({
      data: players.map(({ id, nucleusId, platform, name }) => ({
        id,
        nucleusId: nucleusId ?? null,
        platform,
        name: name ?? null,
        source,
        nextCheckAt: now,
      })),
      skipDuplicates: true,
    });
    return count;
  }

  /**
   * Finds a player by the exact name on the platform. The lookup brings the
   * whole profile, so it is stored as a check (a new player enters the
   * sample with the given source). Null when no player has the name.
   */
  async findByName(
    name: string,
    platform: Platform,
    source: Bf6PlayerSource,
    now = new Date(),
  ): Promise<{ id: bigint; isNew: boolean } | null> {
    const profile = await this.gameTools.findPlayer(name, platform);
    if (!profile) return null;
    const known = await this.prisma.bf6Player.findUnique({
      where: { id: profile.id },
    });
    await this.saveCheck(profile, now, {
      player: known,
      source,
      platform: platformOf(platform),
    });
    return { id: profile.id, isNew: !known };
  }

  /**
   * Checks the players due, by tier (NEW, DAILY, WEEKLY, MONTHLY) and then
   * the longest due, up to limit or until the deadline (ms). Stops when
   * GameTools keeps refusing (429) or failing after the retries.
   */
  async refreshDue(
    { limit, deadline }: { limit: number; deadline?: number },
    now = new Date(),
  ): Promise<RefreshResult> {
    const result: RefreshResult = { checked: 0, active: 0, failed: 0 };
    // the time of each check: a run takes up to an hour
    const started = Date.now();
    const at = () => new Date(now.getTime() + (Date.now() - started));
    const used = () => result.checked + result.failed;
    const done = () =>
      used() >= limit || (deadline !== undefined && Date.now() >= deadline);

    while (!done()) {
      const players = await this.prisma.bf6Player.findMany({
        where: {
          priorityTier: { not: Bf6PriorityTier.GONE },
          nextCheckAt: { lte: now },
        },
        // the enum order: NEW, DAILY, WEEKLY, MONTHLY
        orderBy: [{ priorityTier: 'asc' }, { nextCheckAt: 'asc' }],
        take: Math.min(BATCH, limit - used()),
      });
      if (players.length === 0) break;

      for (const player of players) {
        if (done()) break;
        try {
          const profile = await this.gameTools.getProfile(
            player.id,
            player.nucleusId,
          );
          if (profile) {
            const active = await this.saveCheck(profile, at(), { player });
            result.checked++;
            if (active) result.active++;
            continue;
          }
          await this.registerNotFound(player, at());
          result.failed++;
        } catch (error) {
          // the API refuses: the run stops, the player stays due
          if (error instanceof GameToolsRateLimitError) return result;
          this.logger.warn(
            `Check of player ${player.id} failed: ${(error as Error).message}`,
          );
          await this.prisma.bf6Player.update({
            where: { id: player.id },
            data: {
              nextCheckAt: new Date(at().getTime() + RETRY_AFTER_ERROR_MS),
            },
          });
          result.failed++;
          // GameTools is down: the next run tries again
          if (error instanceof GameToolsUnavailableError) return result;
        }
      }
    }
    return result;
  }

  /**
   * Stores a check: the weapons that changed since the previous one, the
   * totals (the base of the next), the weapons seen and the next check.
   * Returns whether the player was active (kills changed).
   */
  async saveCheck(
    profile: PlayerProfile,
    now: Date,
    {
      player,
      source = Bf6PlayerSource.SEED,
      platform = Bf6Platform.PC,
    }: {
      player: Bf6Player | null;
      source?: Bf6PlayerSource;
      platform?: Bf6Platform;
    },
  ): Promise<boolean> {
    const id = player?.id ?? profile.id;
    const lastCheckedAt = player?.lastCheckedAt ?? null;
    // no totals (the first check, or a monthly player): this check is the
    // baseline of the next changes
    const previous =
      lastCheckedAt && player!.weaponTotals
        ? (player!.weaponTotals as Record<string, WeaponTotals>)
        : null;
    const { totals, changes } = weaponChanges(previous, profile.weapons);
    const kills = BigInt(Math.round(profile.kills));
    const changed =
      lastCheckedAt !== null &&
      (changes.length > 0 ||
        (player!.totalKillsSnapshot !== null &&
          kills !== player!.totalKillsSnapshot));
    const schedule = scheduleAfterCheck(
      {
        firstCheck: lastCheckedAt === null,
        changed,
        lastActiveAt: player?.lastActiveAt ?? null,
        createdAt: player?.createdAt ?? now,
      },
      now,
      this.dailyMs,
    );
    const state = {
      nucleusId: profile.userId ?? player?.nucleusId ?? null,
      // the name comes only when the player was found by it
      name: profile.userName ?? player?.name ?? null,
      priorityTier: schedule.tier,
      nextCheckAt: schedule.nextCheckAt,
      lastCheckedAt: now,
      lastActiveAt: schedule.lastActiveAt,
      totalKillsSnapshot: kills,
      // a monthly player's next change would span a month, outside every
      // window: only the kills are kept (to notice the return), and the
      // check after the return is the new baseline
      weaponTotals:
        schedule.tier === Bf6PriorityTier.MONTHLY
          ? Prisma.DbNull
          : (totals as Prisma.InputJsonValue),
      failures: 0,
    };
    const specs = await this.specIds();

    await this.prisma.$transaction([
      this.prisma.bf6Player.upsert({
        where: { id },
        create: { id, source, platform, ...state },
        update: state,
      }),
      this.prisma.bf6Weapon.createMany({
        data: profile.weapons.map((weapon) => ({
          id: weapon.id,
          name: weapon.name,
          type: weapon.type,
          image: weapon.image || null,
          specId: specs.get(matchName(weapon.name)) ?? null,
        })),
        skipDuplicates: true,
      }),
      this.prisma.bf6PlayerWeaponSnapshot.createMany({
        data: changes.map(({ weapon, totals: current, delta }) => ({
          playerId: id,
          weaponId: weapon.id,
          takenAt: now,
          // changes exist only after a previous check with the totals
          periodStart: lastCheckedAt!,
          kills: current[0],
          headshotKills: current[1],
          shotsFired: BigInt(current[2]),
          shotsHit: BigInt(current[3]),
          seconds: current[4],
          damage: BigInt(current[5]),
          hipfireKills: current[6],
          scopedKills: current[7],
          multiKills: current[8],
          spawns: current[9],
          dKills: delta[0],
          dHeadshots: delta[1],
          dShotsFired: delta[2],
          dShotsHit: delta[3],
          dSeconds: delta[4],
          dDamage: BigInt(delta[5]),
          dHipfireKills: delta[6],
          dScopedKills: delta[7],
          dMultiKills: delta[8],
          dSpawns: delta[9],
        })),
        skipDuplicates: true,
      }),
    ]);
    return changed;
  }

  /**
   * Deletes the changes older than `before`: the meta windows read the last
   * days only, and the totals of each player stay in weapon_totals
   */
  async deleteSnapshotsBefore(before: Date): Promise<number> {
    const { count } = await this.prisma.bf6PlayerWeaponSnapshot.deleteMany({
      where: { takenAt: { lt: before } },
    });
    return count;
  }

  /** Players of the sample in each tier: the size of each queue */
  async countByTier(): Promise<Record<Bf6PriorityTier, number>> {
    const rows = await this.prisma.bf6Player.groupBy({
      by: ['priorityTier'],
      _count: { _all: true },
    });
    const counts = Object.fromEntries(
      Object.values(Bf6PriorityTier).map((tier) => [tier, 0]),
    ) as Record<Bf6PriorityTier, number>;
    for (const row of rows) counts[row.priorityTier] = row._count._all;
    return counts;
  }

  private async registerNotFound(player: Bf6Player, now: Date) {
    const next = scheduleAfterNotFound(player.failures, now);
    this.logger.warn(`Player ${player.id} not found (${next.failures} times)`);
    await this.prisma.bf6Player.update({
      where: { id: player.id },
      data: {
        failures: next.failures,
        nextCheckAt: next.nextCheckAt,
        ...(next.tier && { priorityTier: next.tier }),
      },
    });
  }

  /** Sym.gg codename by the matching name of the weapon */
  private async specIds(): Promise<Map<string, string>> {
    const specs = await this.prisma.bf6WeaponSpec.findMany({
      select: { id: true, name: true },
    });
    return new Map(specs.map((spec) => [matchName(spec.name), spec.id]));
  }
}
