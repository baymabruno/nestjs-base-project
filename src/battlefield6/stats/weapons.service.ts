import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from '../../config/env.validation.js';
import {
  Bf6MetaWindow,
  Bf6PriorityTier,
  type Bf6Weapon,
  type Bf6WeaponMetaSummary,
  type Bf6WeaponSpec,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { BF6_LOCK } from '../collection/collection-run.service.js';
import { damageAt, timeToKill, weaponSlug } from '../weapons.js';
import {
  RANGE_METERS,
  RANGES,
  effectiveRange,
  handlingValues,
  rangeOfSpec,
  rangeOfType,
  rangeShares,
  rankIndex,
  shotsToKill,
  type Range,
} from './ranges.js';
import { rawScore, stretchScores, tierOf } from './score.js';
import type {
  Battlefield6Attachment,
  Battlefield6Loadout,
  Battlefield6Weapon,
  Battlefield6WeaponDetails,
  Battlefield6Weapons,
  MetaWindow,
  WeaponRanges,
} from './stats.schemas.js';

// distance of the time to kill of the list
const LIST_TTK_METERS = 10;
// distances of the damage and the time to kill of the weapon page
const METERS = [0, 10, 20, 30, 40, 50, 60, 75, 100, 125, 150];

const WINDOW: Record<MetaWindow, Bf6MetaWindow> = {
  total: Bf6MetaWindow.TOTAL,
  '24h': Bf6MetaWindow.DAY,
  '7d': Bf6MetaWindow.WEEK,
};

type Indices = {
  hipfire: number | null;
  precision: number | null;
  control: number | null;
};
const NO_INDICES: Indices = { hipfire: null, precision: null, control: null };

const round = (value: number, digits = 4) =>
  Math.round(value * 10 ** digits) / 10 ** digits;

/**
 * A weapon counts in the ranking of a range when at least this share of its
 * use is in that range
 */
export const MIN_RANGE_SHARE = 0.2;

type CatalogEntry = { weapon: Bf6Weapon; spec: Bf6WeaponSpec | undefined };

/**
 * The meta of the weapons in a window, as the last collection calculated it
 * (bf6_weapon_meta_summary), with the attributes of Sym.gg
 */
@Injectable()
export class WeaponsService {
  private readonly minPlayers: number;
  private readonly minMinutes: number;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService<Env, true>,
  ) {
    this.minPlayers = config.get('BF6_META_MIN_PLAYERS', { infer: true });
    this.minMinutes = config.get('BF6_META_MIN_MINUTES', { infer: true });
  }

  /** The weapons used in the window: the ranked by score, then by minutes */
  async getWeapons(window: MetaWindow): Promise<Battlefield6Weapons> {
    const [header, rows, catalog, collection, inSample, checked, specList] =
      await Promise.all([
        this.header(window),
        this.prisma.bf6WeaponMetaSummary.findMany({
          where: { window: WINDOW[window] },
        }),
        this.catalog(),
        this.prisma.jobState.findUnique({ where: { name: BF6_LOCK } }),
        this.prisma.bf6Player.count({
          where: { priorityTier: { not: Bf6PriorityTier.GONE } },
        }),
        this.prisma.bf6Player.count({
          where: {
            priorityTier: { not: Bf6PriorityTier.GONE },
            lastCheckedAt: { not: null },
          },
        }),
        this.prisma.bf6WeaponSpec.findMany(),
      ]);
    const ranges = this.ranges(rows, catalog);
    const indices = this.indices(specList);
    const weapons = rows
      .flatMap((row) => {
        const entry = catalog.get(row.weaponId);
        return entry
          ? [
              this.toWeapon(
                row,
                entry,
                ranges.get(row.weaponId)!,
                (entry.spec && indices.get(entry.spec.id)) || NO_INDICES,
              ),
            ]
          : [];
      })
      .sort(
        (a, b) => (b.score ?? -1) - (a.score ?? -1) || b.minutes - a.minutes,
      );
    return {
      ...header,
      updatedAt: rows[0]?.computedAt.toISOString() ?? null,
      lastCollectionAt: collection?.lastRunAt?.toISOString() ?? null,
      sample: { players: inSample, checked },
      players: rows[0]?.samplePlayers ?? 0,
      minPlayers: this.minPlayers,
      minMinutes: this.minMinutes,
      weapons,
    };
  }

  /**
   * A weapon of the catalog (by the GameTools id or the name in the URL),
   * its meta in the window and its attributes
   */
  async getWeapon(
    idOrSlug: string,
    window: MetaWindow,
  ): Promise<Battlefield6WeaponDetails> {
    const [header, catalog] = await Promise.all([
      this.header(window),
      this.catalog(),
    ]);
    const entry =
      catalog.get(idOrSlug) ??
      [...catalog.values()].find(
        ({ weapon }) => weaponSlug(weapon.name) === idOrSlug,
      );
    if (!entry) throw new NotFoundException('Weapon not found');
    const { weapon, spec } = entry;
    // the ranges compare the weapon with the others of the window
    const [rows, specList, loadouts, attachments] = await Promise.all([
      this.prisma.bf6WeaponMetaSummary.findMany({
        where: { window: WINDOW[window] },
      }),
      this.prisma.bf6WeaponSpec.findMany(),
      this.prisma.bf6WeaponLoadout.findMany({
        where: { weaponId: weapon.id },
        orderBy: { position: 'asc' },
      }),
      this.prisma.bf6WeaponAttachment.findMany({
        where: { weaponId: weapon.id },
        orderBy: [{ slot: 'asc' }, { position: 'asc' }],
      }),
    ]);
    const row = rows.find((other) => other.weaponId === weapon.id);
    const ranges = this.ranges(rows, catalog);
    const indices = (spec && this.indices(specList).get(spec.id)) || NO_INDICES;

    return {
      ...header,
      weapon: row
        ? this.toWeapon(row, entry, ranges.get(row.weaponId)!, indices)
        : null,
      range: spec
        ? { effective: effectiveRange(spec), class: rangeOfSpec(spec) }
        : { effective: null, class: rangeOfType(weapon.type) },
      name: weapon.name,
      type: weapon.type,
      image: weapon.image,
      specs: spec
        ? {
            class: spec.class,
            rpm: round(spec.rpm, 1),
            magSize: spec.magSize,
            pellets: spec.pellets,
            velocity: spec.velocity,
            reloadSeconds: spec.reloadSeconds,
            reloadEmptySeconds: spec.reloadEmptySeconds,
            deploySeconds: spec.deploySeconds,
            ammo: spec.ammo,
            damage: METERS.map((meters) => ({
              meters,
              damage: round(damageAt(spec.damages, spec.distances, meters), 1),
            })),
            ttk: METERS.map((meters) => ({
              meters,
              ms: timeToKill(spec, meters),
              shots: shotsToKill(spec, meters),
            })),
            indices,
          }
        : null,
      loadouts: loadouts.map((loadout) => ({
        kind: loadout.kind,
        title: loadout.title,
        focus: loadout.focus,
        totalPoints: loadout.totalPoints,
        magSize: loadout.magSize,
        impact: loadout.impact as Battlefield6Loadout['impact'],
        attachments: loadout.attachments as Battlefield6Loadout['attachments'],
      })),
      attachments: attachments.map((attachment) => ({
        slot: attachment.slot,
        id: attachment.attachmentId,
        name: attachment.name,
        original: attachment.original,
        points: attachment.points,
        impact: attachment.impact as Battlefield6Attachment['impact'],
        magSize: attachment.magSize,
        default: attachment.isDefault,
        mount: attachment.mount,
        note: attachment.note,
      })),
    };
  }

  private toWeapon(
    row: Bf6WeaponMetaSummary,
    { weapon, spec }: CatalogEntry,
    ranges: WeaponRanges,
    indices: Indices,
  ): Battlefield6Weapon {
    return {
      id: weapon.id,
      slug: weaponSlug(weapon.name),
      name: weapon.name,
      type: weapon.type,
      image: weapon.image,
      players: row.players,
      pickRate: round(row.pickRate),
      minutes: Math.round(row.minutes),
      usageRate: round(row.usageRate),
      kills: row.kills,
      kpm: round(row.kpm, 3),
      adjustedKpm: round(row.adjustedKpm, 3),
      dpm: round(row.minutes > 0 ? Number(row.damage) / row.minutes : 0, 1),
      accuracy: row.accuracy === null ? null : round(row.accuracy),
      headshotRate: row.headshotRate === null ? null : round(row.headshotRate),
      significant: row.significant,
      score: row.score,
      tier: row.tier as Battlefield6Weapon['tier'],
      rpm: spec ? round(spec.rpm, 1) : null,
      magSize: spec?.magSize ?? null,
      ttk: spec ? timeToKill(spec, LIST_TTK_METERS) : null,
      hipfireRate:
        row.hipfireKills + row.scopedKills > 0
          ? round(row.hipfireKills / (row.hipfireKills + row.scopedKills))
          : null,
      // only the players whose lives are known: their kills over their lives
      killsPerLife:
        row.spawns > 0 ? round(row.lifeKills / row.spawns, 3) : null,
      multiKillRate:
        row.lifeKills > 0 ? round(row.multiKills / row.lifeKills) : null,
      indices,
      ...ranges,
    };
  }

  /**
   * How each weapon of the window is used by range (docs/CALCULOS.md): its
   * time equipped split by the kills without aiming (short) and aiming (the
   * range of the weapon); the usage of a range is its share of the time of
   * all the weapons in that range, and the score of the range the same
   * formula of the meta, stretched among the ranked weapons with at least
   * MIN_RANGE_SHARE of their use in it
   */
  private ranges(
    rows: Bf6WeaponMetaSummary[],
    catalog: Map<string, CatalogEntry>,
  ): Map<string, WeaponRanges> {
    const kills = rows.reduce((sum, row) => sum + row.kills, 0);
    const minutes = rows.reduce((sum, row) => sum + row.minutes, 0);
    const meanKpm = minutes > 0 ? kills / minutes : 0;

    const split = rows.map((row) => {
      const entry = catalog.get(row.weaponId);
      const weaponRange: Range = entry?.spec
        ? rangeOfSpec(entry.spec)
        : rangeOfType(entry?.weapon.type ?? '');
      const shares = rangeShares(
        row.hipfireKills,
        row.scopedKills,
        weaponRange,
      );
      return { row, spec: entry?.spec, weaponRange, shares };
    });
    const rangeSeconds = Object.fromEntries(
      RANGES.map((range) => [
        range,
        split.reduce(
          (sum, { row, shares }) => sum + row.minutes * shares[range],
          0,
        ),
      ]),
    ) as Record<Range, number>;

    // the score of each range among the weapons that count in it
    const scores = new Map<string, Partial<Record<Range, number>>>();
    for (const range of RANGES) {
      const ranked = split.filter(
        ({ row, shares }) =>
          row.significant && shares[range] >= MIN_RANGE_SHARE,
      );
      const stretched = stretchScores(
        ranked.map(({ row, shares }) =>
          rawScore(
            (100 * row.minutes * shares[range]) / (rangeSeconds[range] || 1),
            row.adjustedKpm,
            meanKpm,
          ),
        ),
      );
      ranked.forEach(({ row }, index) => {
        scores.set(row.weaponId, {
          ...scores.get(row.weaponId),
          [range]: stretched[index],
        });
      });
    }

    return new Map(
      split.map(({ row, spec, weaponRange, shares }) => {
        const byRange = Object.fromEntries(
          RANGES.map((range) => {
            const score = scores.get(row.weaponId)?.[range] ?? null;
            return [
              range,
              {
                share: round(shares[range]),
                usageRate: round(
                  rangeSeconds[range] > 0
                    ? (row.minutes * shares[range]) / rangeSeconds[range]
                    : 0,
                ),
                score,
                tier: score === null ? null : tierOf(score),
                // the time to kill at the distance of the range
                ttk: spec ? timeToKill(spec, RANGE_METERS[range]) : null,
              },
            ];
          }),
        ) as WeaponRanges['ranges'];
        return [row.weaponId, { rangeClass: weaponRange, ranges: byRange }];
      }),
    );
  }

  /**
   * Hipfire, precision and control of every weapon of the Sym.gg data, 0 to
   * 100 by its place among all of them (ranges.ts), by Sym.gg codename
   */
  private indices(specs: Bf6WeaponSpec[]): Map<string, Indices> {
    const values = specs.map((spec) => ({
      id: spec.id,
      ...handlingValues(spec),
    }));
    const ranked = (key: keyof Indices) =>
      rankIndex(new Map(values.map((value) => [value.id, value[key]])));
    const hipfire = ranked('hipfire');
    const precision = ranked('precision');
    const control = ranked('control');
    return new Map(
      specs.map((spec) => [
        spec.id,
        {
          hipfire: hipfire.get(spec.id) ?? null,
          precision: precision.get(spec.id) ?? null,
          control: control.get(spec.id) ?? null,
        },
      ]),
    );
  }

  /** The window, the season and the version of the Sym.gg data */
  private async header(window: MetaWindow) {
    const [season, spec, row] = await Promise.all([
      this.prisma.bf6Season.findFirst({ where: { endedAt: null } }),
      this.prisma.bf6WeaponSpec.findFirst({ select: { version: true } }),
      this.prisma.bf6WeaponMetaSummary.findFirst({
        where: { window: WINDOW[window] },
        select: { windowStart: true, windowEnd: true },
      }),
    ]);
    return {
      window,
      // the totals have no start: every season of the accounts
      windowStart:
        window === 'total' ? null : (row?.windowStart.toISOString() ?? null),
      windowEnd: row?.windowEnd.toISOString() ?? null,
      season: season
        ? {
            name: season.name,
            number: season.number,
            startedAt: season.startedAt.toISOString(),
          }
        : null,
      specsVersion: spec?.version ?? null,
    };
  }

  /** Every weapon seen, with its Sym.gg attributes */
  private async catalog() {
    const [weapons, specs] = await Promise.all([
      this.prisma.bf6Weapon.findMany(),
      this.prisma.bf6WeaponSpec.findMany(),
    ]);
    const specById = new Map(specs.map((spec) => [spec.id, spec]));
    return new Map(
      weapons.map((weapon) => [
        weapon.id,
        {
          weapon,
          spec: weapon.specId ? specById.get(weapon.specId) : undefined,
        },
      ]),
    );
  }
}
