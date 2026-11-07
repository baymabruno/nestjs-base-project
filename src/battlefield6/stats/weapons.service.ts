import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from '../../config/env.validation.js';
import {
  Bf6MetaWindow,
  type Bf6Weapon,
  type Bf6WeaponMetaSummary,
  type Bf6WeaponSpec,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { damageAt, timeToKill, weaponSlug } from '../weapons.js';
import type {
  Battlefield6Weapon,
  Battlefield6WeaponDetails,
  Battlefield6Weapons,
  MetaWindow,
} from './stats.schemas.js';

// distance of the time to kill of the list
const LIST_TTK_METERS = 10;
// distances of the damage and the time to kill of the weapon page
const METERS = [0, 10, 20, 30, 40, 50, 60, 75, 100, 125, 150];

const WINDOW: Record<MetaWindow, Bf6MetaWindow> = {
  '24h': Bf6MetaWindow.DAY,
  '7d': Bf6MetaWindow.WEEK,
};

const round = (value: number, digits = 4) =>
  Math.round(value * 10 ** digits) / 10 ** digits;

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
    const [header, rows, catalog] = await Promise.all([
      this.header(window),
      this.prisma.bf6WeaponMetaSummary.findMany({
        where: { window: WINDOW[window] },
      }),
      this.catalog(),
    ]);
    const weapons = rows
      .flatMap((row) => {
        const weapon = catalog.get(row.weaponId);
        return weapon ? [this.toWeapon(row, weapon.weapon, weapon.spec)] : [];
      })
      .sort(
        (a, b) => (b.score ?? -1) - (a.score ?? -1) || b.minutes - a.minutes,
      );
    return {
      ...header,
      updatedAt: rows[0]?.computedAt.toISOString() ?? null,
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
    const row = await this.prisma.bf6WeaponMetaSummary.findUnique({
      where: {
        window_weaponId: { window: WINDOW[window], weaponId: weapon.id },
      },
    });

    return {
      ...header,
      weapon: row ? this.toWeapon(row, weapon, spec) : null,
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
            })),
          }
        : null,
    };
  }

  private toWeapon(
    row: Bf6WeaponMetaSummary,
    weapon: Bf6Weapon,
    spec: Bf6WeaponSpec | undefined,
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
    };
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
      windowStart: row?.windowStart.toISOString() ?? null,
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
