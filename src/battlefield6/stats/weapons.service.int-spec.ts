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
      adjustedKpm: number;
      hipfireKills: number;
      scopedKills: number;
      multiKills: number;
      spawns: number;
      lifeKills: number;
      windowStart: Date;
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
      lastCollectionAt: null,
      sample: { players: 0, checked: 0 },
      players: 0,
      minPlayers: 20,
      minMinutes: 300,
      weapons: [],
    });
  });

  it('tells the sample and the last collection before any change', async () => {
    const collectedAt = new Date('2026-11-08T17:20:00Z');
    await prisma.jobState.create({
      data: { name: 'battlefield-6', lastRunAt: collectedAt },
    });
    await prisma.bf6Player.createMany({
      data: [
        {
          id: 1n,
          platform: 'PC',
          source: 'SERVER_OWNER',
          lastCheckedAt: collectedAt,
        },
        {
          id: 2n,
          platform: 'PC',
          source: 'SERVER_OWNER',
          lastCheckedAt: collectedAt,
        },
        { id: 3n, platform: 'PSN', source: 'SEARCH' },
        { id: 4n, platform: 'PC', source: 'SEED', priorityTier: 'GONE' },
      ],
    });

    expect(await weapons.getWeapons('7d')).toMatchObject({
      updatedAt: null,
      lastCollectionAt: collectedAt.toISOString(),
      sample: { players: 3, checked: 2 },
      players: 0,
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
      // no kills without aiming or aiming stored: all in its range
      hipfireRate: null,
      rangeClass: 'medium',
      // no lives or multikills stored
      killsPerLife: null,
      multiKillRate: null,
      // no spread data in the Sym.gg sheet of the seed
      indices: { hipfire: null, precision: null, control: null },
      ranges: {
        short: { share: 0, usageRate: 0, score: null, tier: null, ttk: 217 },
        // the time of the medium range: 600 + 50 + 80 minutes; the only
        // ranked weapon in it, in the middle
        medium: {
          share: 1,
          usageRate: 0.8219,
          score: 50,
          tier: 'B',
          ttk: 289,
        },
        long: { share: 0, usageRate: 0, score: null, tier: null, ttk: 361 },
      },
    });
    // without Sym.gg data: the range of the type
    expect(result.weapons[0]).toMatchObject({
      rpm: null,
      magSize: null,
      ttk: null,
      rangeClass: 'long',
      ranges: { long: { share: 1, usageRate: 1, score: 50, ttk: null } },
    });
  });

  it('reads the totals of the sample by default, without a start', async () => {
    await seed();
    await prisma.bf6WeaponMetaSummary.create({
      data: summary('TOTAL', 'wp_ar_m433', {
        windowStart: now,
        // 300 kills, 240 of them by the players whose lives are known
        kills: 300,
        lifeKills: 240,
        multiKills: 24,
        spawns: 160,
      }),
    });

    const total = await weapons.getWeapons('total');

    expect(total).toMatchObject({ window: 'total', windowStart: null });
    expect(total.weapons).toHaveLength(1);
    // the kills per life and the multikills only of those players
    expect(total.weapons[0]).toMatchObject({
      id: 'wp_ar_m433',
      killsPerLife: 1.5,
      multiKillRate: 0.1,
    });
  });

  it('gives the handling indices of each weapon of the list', async () => {
    await seed();
    await prisma.bf6WeaponSpec.update({
      where: { id: 'hk433' },
      data: {
        hipSpread: 1,
        hipSpreadPerShot: 0.5,
        adsSpread: 0.1,
        adsSpreadPerShot: 0.1,
        recoil: 0.5,
        recoilVariation: 20,
      },
    });
    // a worse weapon in every index, not in the catalog
    await prisma.bf6WeaponSpec.create({
      data: {
        id: 'worse',
        name: 'Worse',
        class: 'mg',
        rpm: 600,
        damages: [25],
        distances: [0],
        pellets: 1,
        magSize: 100,
        velocity: 600,
        hipSpread: 4,
        hipSpreadPerShot: 1,
        adsSpread: 0.5,
        adsSpreadPerShot: 0.5,
        recoil: 1.5,
        recoilVariation: 40,
        version: '2.1.1.0 (13 OCT 2026)',
        updatedAt: now,
      },
    });

    const day = await weapons.getWeapons('24h');

    expect(
      day.weapons.find((weapon) => weapon.id === 'wp_ar_m433'),
    ).toMatchObject({
      indices: { hipfire: 100, precision: 100, control: 100 },
    });
    // without Sym.gg data: no indices
    expect(
      day.weapons.find((weapon) => weapon.id === 'wp_snp_cdx40')!.indices,
    ).toEqual({ hipfire: null, precision: null, control: null });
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
    expect(ttk[3]).toEqual({ meters: 30, ms: 289, shots: 5 });
    // the same shots up to 20 m: a medium range weapon
    expect(byId.range).toEqual({ effective: 20, class: 'medium' });
    // no spread data: no indices
    expect(byId.specs!.indices).toEqual({
      hipfire: null,
      precision: null,
      control: null,
    });
  });

  it('splits the use by range: hip fire short, aiming the range of the weapon', async () => {
    await seed();
    await prisma.bf6WeaponMetaSummary.deleteMany();
    await prisma.bf6WeaponMetaSummary.createMany({
      data: [
        // M433 (medium): a quarter of the kills without aiming
        summary('DAY', 'wp_ar_m433', {
          minutes: 400,
          kills: 200,
          hipfireKills: 50,
          scopedKills: 150,
        }),
        // ELR-40 (long, by the type): all aiming
        summary('DAY', 'wp_snp_cdx40', {
          minutes: 600,
          kills: 300,
          scopedKills: 300,
        }),
        // Mk 24 (medium, by the type): mostly without aiming, better KPM
        summary('DAY', 'wp_ar_mk24', {
          minutes: 200,
          kills: 200,
          adjustedKpm: 0.9,
          hipfireKills: 180,
          scopedKills: 20,
        }),
        // not ranked anywhere
        summary('DAY', 'wp_ar_b36', {
          significant: false,
          minutes: 100,
          hipfireKills: 10,
          scopedKills: 90,
        }),
      ],
    });

    const byId = new Map(
      (await weapons.getWeapons('24h')).weapons.map((weapon) => [
        weapon.id,
        weapon,
      ]),
    );
    const m433 = byId.get('wp_ar_m433')!;
    const mk24 = byId.get('wp_ar_mk24')!;
    const b36 = byId.get('wp_ar_b36')!;
    const elr = byId.get('wp_snp_cdx40')!;

    expect(m433.hipfireRate).toBe(0.25);
    expect(m433.ranges.short.share).toBe(0.25);
    expect(m433.ranges.medium.share).toBe(0.75);
    // short range time: 100 (M433) + 180 (Mk 24) + 10 (B36A4) minutes
    expect(m433.ranges.short.usageRate).toBe(0.3448);
    expect(mk24.ranges.short.usageRate).toBe(0.6207);
    // medium range time: 300 + 20 + 90
    expect(m433.ranges.medium.usageRate).toBe(0.7317);
    expect(elr.ranges.long).toMatchObject({ share: 1, usageRate: 1 });

    // short: M433 (25%) and Mk 24 (90%) are ranked, the best at 99
    expect(mk24.ranges.short).toMatchObject({ score: 99, tier: 'S' });
    expect(m433.ranges.short).toMatchObject({ score: 0, tier: 'D' });
    // medium: Mk 24 has only 10% of its use there
    expect(mk24.ranges.medium.score).toBeNull();
    expect(m433.ranges.medium.score).toBe(50);
    // B36A4 is not significant: no score in any range
    for (const range of ['short', 'medium', 'long'] as const) {
      expect(b36.ranges[range].score).toBeNull();
      expect(b36.ranges[range].tier).toBeNull();
    }
  });

  it('ranks the handling of a weapon among all the weapons', async () => {
    await seed();
    const spec = (id: string, hip: number, ads: number, recoil: number) => ({
      id,
      name: id,
      class: 'assaultrifle',
      rpm: 600,
      damages: [25],
      distances: [0],
      pellets: 1,
      magSize: 30,
      velocity: 600,
      version: 'v',
      updatedAt: now,
      hipSpread: hip,
      hipSpreadPerShot: 0.5,
      adsSpread: ads,
      adsSpreadPerShot: 0.1,
      recoil,
      recoilVariation: 20,
    });
    await prisma.bf6WeaponSpec.update({
      where: { id: 'hk433' },
      data: {
        hipSpread: 2,
        hipSpreadPerShot: 0.5,
        adsSpread: 0.05,
        adsSpreadPerShot: 0.1,
        recoil: 0.6,
        recoilVariation: 20,
      },
    });
    await prisma.bf6WeaponSpec.createMany({
      data: [
        // better hipfire and control, worse precision
        spec('a', 1, 0.2, 0.3),
        // worse hipfire, better precision and control
        spec('b', 3, 0.01, 0.4),
      ],
    });

    const { specs } = await weapons.getWeapon('m433', '24h');

    // hipfire: the middle; precision: the middle; control: the worst
    expect(specs!.indices).toEqual({ hipfire: 50, precision: 50, control: 0 });
  });

  it('gives a weapon nobody used in the window, without its meta', async () => {
    await seed();

    const result = await weapons.getWeapon('elr-40', '7d');

    expect(result).toMatchObject({ name: 'ELR-40', weapon: null, specs: null });
  });

  it('gives the loadouts of the weapon in their order (none for the others)', async () => {
    await seed();
    const loadout = (kind: string, position: number) => ({
      weaponId: 'wp_ar_m433',
      kind,
      position,
      title: `Build ${kind}`,
      focus: 'Meta geral · curto alcance',
      totalPoints: 100,
      magSize: 30,
      impact: { recoil: 2 },
      attachments: [
        {
          slot: 'Boca',
          name: 'Compensador',
          original: 'Compensator',
          points: 10,
          impact: { recoil: 2 },
          why: 'Tira 2 níveis de recuo.',
        },
      ],
      source: 'test',
      generatedAt: now,
    });
    await prisma.bf6WeaponLoadout.createMany({
      data: [loadout('alternativa', 1), loadout('principal', 0)],
    });

    const { loadouts } = await weapons.getWeapon('m433', '24h');
    const other = await weapons.getWeapon('elr-40', '24h');

    expect(loadouts.map((item) => item.kind)).toEqual([
      'principal',
      'alternativa',
    ]);
    expect(loadouts[0]).toEqual({
      kind: 'principal',
      title: 'Build principal',
      focus: 'Meta geral · curto alcance',
      totalPoints: 100,
      magSize: 30,
      impact: { recoil: 2 },
      attachments: [
        {
          slot: 'Boca',
          name: 'Compensador',
          original: 'Compensator',
          points: 10,
          impact: { recoil: 2 },
          why: 'Tira 2 níveis de recuo.',
        },
      ],
    });
    expect(other.loadouts).toEqual([]);
  });

  it('gives the attachments of the weapon by slot, in their order (none for the others)', async () => {
    await seed();
    const attachment = (
      slot: string,
      attachmentId: string,
      position: number,
      extra: object = {},
    ) => ({
      weaponId: 'wp_ar_m433',
      slot,
      attachmentId,
      position,
      name: attachmentId,
      original: attachmentId,
      points: 10,
      impact: {},
      isDefault: false,
      ...extra,
    });
    await prisma.bf6WeaponAttachment.createMany({
      data: [
        attachment('Pente', '40_rnd', 1, { magSize: 40, points: 20 }),
        attachment('Boca', 'dp_brake', 0, {
          name: 'Freio de boca de duas portas',
          original: 'Double-Port Brake',
          impact: { recoil: 1 },
          note: 'Atirar revela você no minimapa',
        }),
        attachment('Pente', '30_rnd', 0, { magSize: 30, isDefault: true }),
        attachment('Laser', '5mw_red', 0, { mount: 'rail' }),
      ],
    });

    const { attachments } = await weapons.getWeapon('m433', '24h');
    const other = await weapons.getWeapon('elr-40', '24h');

    expect(attachments.map((item) => `${item.slot}/${item.id}`)).toEqual([
      'Boca/dp_brake',
      'Laser/5mw_red',
      'Pente/30_rnd',
      'Pente/40_rnd',
    ]);
    expect(attachments[0]).toEqual({
      slot: 'Boca',
      id: 'dp_brake',
      name: 'Freio de boca de duas portas',
      original: 'Double-Port Brake',
      points: 10,
      impact: { recoil: 1 },
      magSize: null,
      default: false,
      mount: null,
      note: 'Atirar revela você no minimapa',
    });
    expect(attachments[1].mount).toBe('rail');
    expect(attachments[2]).toMatchObject({ magSize: 30, default: true });
    expect(other.attachments).toEqual([]);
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
