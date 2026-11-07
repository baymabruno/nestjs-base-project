import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createTestPrisma,
  resetDatabase,
} from '../../../test/support/database.js';
import { Env } from '../../config/env.validation.js';
import { Bf6MetaWindow } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { WeaponsService } from './weapons.service.js';

const now = new Date('2026-11-07T12:00:00Z');
const dayAgo = new Date('2026-11-06T12:00:00Z');

describe('WeaponsService', () => {
  let prisma: PrismaService;
  let weapons: WeaponsService;

  beforeAll(() => {
    prisma = createTestPrisma();
    weapons = new WeaponsService(
      prisma,
      new ConfigService({
        BF6_META_MIN_PLAYERS: 20,
        BF6_META_MIN_MINUTES: 300,
      }) as ConfigService<Env, true>,
    );
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const summary = (
    window: Bf6MetaWindow,
    weaponId: string,
    values: Partial<{
      score: number | null;
      tier: string | null;
      significant: boolean;
      minutes: number;
      kills: number;
      damage: bigint;
      accuracy: number | null;
    }> = {},
  ) => ({
    window,
    weaponId,
    windowStart: dayAgo,
    windowEnd: now,
    players: 30,
    samplePlayers: 120,
    minutes: 600,
    kills: 300,
    headshotKills: 60,
    shotsFired: 3000n,
    shotsHit: 600n,
    damage: 60_000n,
    pickRate: 0.25,
    usageRate: 0.123456,
    kpm: 0.5,
    adjustedKpm: 0.48,
    accuracy: 0.2,
    headshotRate: 0.2,
    significant: true,
    score: 70,
    tier: 'A',
    computedAt: now,
    ...values,
  });

  const seed = async () => {
    await prisma.bf6Season.create({
      data: {
        name: 'Season5',
        number: 5,
        startedAt: new Date('2026-10-13T12:00:00Z'),
      },
    });
    await prisma.bf6WeaponSpec.create({
      data: {
        id: 'hk433',
        name: 'M433',
        class: 'assaultrifle',
        rpm: 830.769,
        damages: [25, 25, 20, 20, 16.7],
        distances: [0, 21, 21, 75, 75],
        pellets: 1,
        magSize: 31,
        velocity: 630,
        reloadSeconds: 2.4,
        reloadEmptySeconds: 3,
        deploySeconds: 0.6,
        ammo: '556x45mm NATO',
        version: '2.1.1.0 (13 OCT 2026)',
        updatedAt: now,
      },
    });
    await prisma.bf6Weapon.createMany({
      data: [
        {
          id: 'wp_ar_m433',
          name: 'M433',
          type: 'Assault Rifles',
          image: 'm433.webp',
          specId: 'hk433',
        },
        { id: 'wp_snp_cdx40', name: 'ELR-40', type: 'Rifles' },
        { id: 'wp_ar_mk24', name: 'Mk 24', type: 'Assault Rifles' },
        { id: 'wp_ar_b36', name: 'B36A4', type: 'Assault Rifles' },
      ],
    });
    await prisma.bf6WeaponMetaSummary.createMany({
      data: [
        summary('DAY', 'wp_ar_m433', { score: 40, tier: 'C' }),
        summary('DAY', 'wp_snp_cdx40', { score: 99, tier: 'S' }),
        // not ranked: by the minutes
        summary('DAY', 'wp_ar_mk24', {
          score: null,
          tier: null,
          significant: false,
          minutes: 50,
        }),
        summary('DAY', 'wp_ar_b36', {
          score: null,
          tier: null,
          significant: false,
          minutes: 80,
          accuracy: null,
        }),
        // the week has another order
        summary('WEEK', 'wp_ar_m433', { score: 99, tier: 'S' }),
        // a weapon gone from the catalog
        summary('WEEK', 'wp_gone', { score: 0, tier: 'D' }),
      ],
    });
  };

  it('answers an empty meta before the first collection', async () => {
    expect(await weapons.getWeapons('7d')).toEqual({
      window: '7d',
      windowStart: null,
      windowEnd: null,
      season: null,
      specsVersion: null,
      updatedAt: null,
      players: 0,
      minPlayers: 20,
      minMinutes: 300,
      weapons: [],
    });
  });

  it('lists the ranked weapons by score, then the others by minutes', async () => {
    await seed();

    const result = await weapons.getWeapons('24h');

    expect(result).toMatchObject({
      window: '24h',
      windowStart: dayAgo.toISOString(),
      windowEnd: now.toISOString(),
      season: {
        name: 'Season5',
        number: 5,
        startedAt: '2026-10-13T12:00:00.000Z',
      },
      specsVersion: '2.1.1.0 (13 OCT 2026)',
      updatedAt: now.toISOString(),
      players: 120,
    });
    expect(result.weapons.map((weapon) => weapon.name)).toEqual([
      'ELR-40',
      'M433',
      'B36A4',
      'Mk 24',
    ]);
    expect(result.weapons[1]).toEqual({
      id: 'wp_ar_m433',
      slug: 'm433',
      name: 'M433',
      type: 'Assault Rifles',
      image: 'm433.webp',
      players: 30,
      pickRate: 0.25,
      minutes: 600,
      usageRate: 0.1235,
      kills: 300,
      kpm: 0.5,
      adjustedKpm: 0.48,
      dpm: 100,
      accuracy: 0.2,
      headshotRate: 0.2,
      significant: true,
      score: 40,
      tier: 'C',
      rpm: 830.8,
      magSize: 31,
      // 4 bullets of 25 at 830.769 RPM
      ttk: 217,
    });
    // without Sym.gg data
    expect(result.weapons[0]).toMatchObject({
      rpm: null,
      magSize: null,
      ttk: null,
    });
  });

  it('reads each window apart, leaving out weapons gone from the catalog', async () => {
    await seed();

    const week = await weapons.getWeapons('7d');

    expect(week.weapons.map((weapon) => weapon.id)).toEqual(['wp_ar_m433']);
    expect(week.weapons[0].score).toBe(99);
  });

  it('gives a weapon by the id or the slug, with the attributes by distance', async () => {
    await seed();

    const byId = await weapons.getWeapon('wp_ar_m433', '24h');
    const bySlug = await weapons.getWeapon('m433', '24h');

    expect(bySlug).toEqual(byId);
    expect(byId).toMatchObject({
      window: '24h',
      name: 'M433',
      type: 'Assault Rifles',
      image: 'm433.webp',
      weapon: { id: 'wp_ar_m433', score: 40 },
      specs: {
        class: 'assaultrifle',
        rpm: 830.8,
        magSize: 31,
        pellets: 1,
        velocity: 630,
        reloadSeconds: 2.4,
        reloadEmptySeconds: 3,
        deploySeconds: 0.6,
        ammo: '556x45mm NATO',
      },
    });
    const { damage, ttk } = byId.specs!;
    expect(damage.map((point) => point.meters)).toEqual([
      0, 10, 20, 30, 40, 50, 60, 75, 100, 125, 150,
    ]);
    expect(ttk.map((point) => point.meters)).toEqual(
      damage.map((point) => point.meters),
    );
    expect(damage[2]).toEqual({ meters: 20, damage: 25 });
    expect(damage[3]).toEqual({ meters: 30, damage: 20 });
    expect(damage[8]).toEqual({ meters: 100, damage: 16.7 });
    // 5 bullets of 20 at 830.769 RPM
    expect(ttk[3]).toEqual({ meters: 30, ms: 289 });
  });

  it('gives a weapon nobody used in the window, without its meta', async () => {
    await seed();

    const result = await weapons.getWeapon('elr-40', '7d');

    expect(result).toMatchObject({ name: 'ELR-40', weapon: null, specs: null });
  });

  it('answers 404 for a weapon never seen', async () => {
    await seed();

    await expect(weapons.getWeapon('wp_unknown', '24h')).rejects.toThrow(
      NotFoundException,
    );
    await expect(weapons.getWeapon('unknown', '24h')).rejects.toThrow(
      NotFoundException,
    );
  });
});
