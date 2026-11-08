import { ConfigService } from '@nestjs/config';
import {
  elr40,
  fakeGameTools,
  m433,
  profile,
} from '../../../test/support/battlefield6-fakes.js';
import {
  createTestPrisma,
  resetDatabase,
} from '../../../test/support/database.js';
import { Env } from '../../config/env.validation.js';
import {
  Bf6Platform,
  Bf6PlayerSource,
  Bf6PriorityTier,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  GameToolsClient,
  GameToolsRateLimitError,
  GameToolsUnavailableError,
} from '../gametools/gametools.client.js';
import { PlayersService } from './players.service.js';

const now = new Date('2026-11-07T12:00:00Z');
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const at = (hours: number) => new Date(now.getTime() + hours * HOUR_MS);
const daysOf = (date: Date, from = now) =>
  (date.getTime() - from.getTime()) / DAY_MS;

describe('PlayersService', () => {
  let prisma: PrismaService;

  beforeAll(() => {
    prisma = createTestPrisma();
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const service = (gameTools: GameToolsClient = fakeGameTools()) =>
    new PlayersService(
      prisma,
      gameTools,
      new ConfigService({ BF6_REFRESH_HOURS: 24 }) as ConfigService<Env, true>,
    );

  const player = (id: bigint) =>
    prisma.bf6Player.findUniqueOrThrow({ where: { id } });

  describe('enqueue', () => {
    it('adds only the new players, as NEW and due at once', async () => {
      const players = service();
      expect(
        await players.enqueue(
          [{ id: 1n, platform: Bf6Platform.PC }],
          Bf6PlayerSource.SEED,
          now,
        ),
      ).toBe(1);

      expect(
        await players.enqueue(
          [
            { id: 1n, platform: Bf6Platform.PC },
            { id: 2n, nucleusId: 20n, platform: Bf6Platform.PSN, name: 'Two' },
          ],
          Bf6PlayerSource.SERVER_OWNER,
          now,
        ),
      ).toBe(1);

      expect(await player(1n)).toMatchObject({
        source: 'SEED',
        priorityTier: 'NEW',
        nextCheckAt: now,
        lastCheckedAt: null,
      });
      expect(await player(2n)).toMatchObject({
        nucleusId: 20n,
        platform: 'PSN',
        name: 'Two',
        source: 'SERVER_OWNER',
      });
      expect(await players.enqueue([], Bf6PlayerSource.SEED)).toBe(0);
    });
  });

  describe('saveCheck', () => {
    const first = profile(1n, [
      m433({
        kills: 10,
        headshotKills: 2,
        shotsFired: 100,
        shotsHit: 30,
        timeEquipped: 600,
        damage: 1500,
        hipfireKills: 4,
        scopedKills: 6,
        multiKills: 1,
        spawns: 8,
      }),
      elr40({ kills: 1, timeEquipped: 60 }),
    ]);

    it('takes the baseline on the first check: totals, no changes', async () => {
      const active = await service().saveCheck(first, now, {
        player: null,
        source: Bf6PlayerSource.SEARCH,
        platform: Bf6Platform.XBOX,
      });

      expect(active).toBe(false);
      const stored = await player(1n);
      expect(stored).toMatchObject({
        nucleusId: 1001n,
        platform: 'XBOX',
        source: 'SEARCH',
        priorityTier: 'DAILY',
        lastCheckedAt: now,
        lastActiveAt: null,
        totalKillsSnapshot: 11n,
        failures: 0,
        weaponTotals: {
          wp_ar_m433: [10, 2, 100, 30, 600, 1500, 4, 6, 1, 8],
          wp_snp_cdx40: [1, 0, 0, 0, 60, 0, 0, 0, 0, 0],
        },
      });
      expect(daysOf(stored.nextCheckAt)).toBeGreaterThanOrEqual(0.9);
      expect(daysOf(stored.nextCheckAt)).toBeLessThanOrEqual(1.1);
      expect(await prisma.bf6PlayerWeaponSnapshot.count()).toBe(0);
      // the weapons seen enter the catalog
      expect(await prisma.bf6Weapon.count()).toBe(2);
    });

    it('stores only the weapons that changed, with the change and its period', async () => {
      const players = service();
      await players.saveCheck(first, now, { player: null });
      const second = profile(1n, [
        m433({
          kills: 16,
          headshotKills: 3,
          shotsFired: 160,
          shotsHit: 50,
          timeEquipped: 900,
          damage: 2400,
          hipfireKills: 5,
          scopedKills: 11,
          multiKills: 3,
          spawns: 13,
        }),
        elr40({ kills: 1, timeEquipped: 60 }),
      ]);
      const later = at(24);

      const active = await players.saveCheck(second, later, {
        player: await player(1n),
      });

      expect(active).toBe(true);
      const snapshots = await prisma.bf6PlayerWeaponSnapshot.findMany();
      expect(snapshots).toEqual([
        expect.objectContaining({
          playerId: 1n,
          weaponId: 'wp_ar_m433',
          takenAt: later,
          periodStart: now,
          kills: 16,
          headshotKills: 3,
          shotsFired: 160n,
          shotsHit: 50n,
          seconds: 900,
          damage: 2400n,
          dKills: 6,
          dHeadshots: 1,
          dShotsFired: 60,
          dShotsHit: 20,
          dSeconds: 300,
          dDamage: 900n,
          // the kills without aiming and aiming, and their change
          hipfireKills: 5,
          scopedKills: 11,
          dHipfireKills: 1,
          dScopedKills: 5,
          // the multikills and the lives, and their change
          multiKills: 3,
          spawns: 13,
          dMultiKills: 2,
          dSpawns: 5,
        }),
      ]);
      expect(await player(1n)).toMatchObject({
        priorityTier: 'DAILY',
        lastActiveAt: later,
        lastCheckedAt: later,
        totalKillsSnapshot: 17n,
      });
    });

    it('moves a player without change to the weekly checks', async () => {
      const players = service();
      await players.saveCheck(first, now, { player: null });

      const active = await players.saveCheck(first, at(24), {
        player: await player(1n),
      });

      expect(active).toBe(false);
      const stored = await player(1n);
      expect(stored.priorityTier).toBe('WEEKLY');
      expect(daysOf(stored.nextCheckAt, at(24))).toBeGreaterThan(6);
      expect(await prisma.bf6PlayerWeaponSnapshot.count()).toBe(0);
    });

    it('keeps only the kills of a monthly player, and takes a new baseline when it returns', async () => {
      const players = service();
      await players.saveCheck(first, at(-24 * 40), { player: null });
      await prisma.bf6Player.update({
        where: { id: 1n },
        data: { lastActiveAt: at(-24 * 35) },
      });

      // idle for 35 days: monthly, the totals dropped
      expect(
        await players.saveCheck(first, now, { player: await player(1n) }),
      ).toBe(false);
      expect(await player(1n)).toMatchObject({
        priorityTier: 'MONTHLY',
        weaponTotals: null,
        totalKillsSnapshot: 11n,
      });

      // back: active by the kills, but the change spans a month: a baseline
      const back = profile(1n, [
        m433({ kills: 30, timeEquipped: 2000 }),
        elr40({ kills: 1, timeEquipped: 60 }),
      ]);
      expect(
        await players.saveCheck(back, at(24 * 30), {
          player: await player(1n),
        }),
      ).toBe(true);
      expect(await prisma.bf6PlayerWeaponSnapshot.count()).toBe(0);
      expect(await player(1n)).toMatchObject({
        priorityTier: 'DAILY',
        lastActiveAt: at(24 * 30),
        weaponTotals: {
          wp_ar_m433: [30, 0, 0, 0, 2000, 0, 0, 0, 0, 0],
          wp_snp_cdx40: [1, 0, 0, 0, 60, 0, 0, 0, 0, 0],
        },
      });
    });

    it('counts a change of the profile kills alone as activity', async () => {
      const players = service();
      await players.saveCheck(first, now, { player: null });

      const active = await players.saveCheck(
        { ...first, kills: first.kills + 5 },
        at(24),
        { player: await player(1n) },
      );

      expect(active).toBe(true);
      expect((await player(1n)).lastActiveAt).toEqual(at(24));
    });

    it('links the weapons to the Sym.gg attributes of the same name', async () => {
      await prisma.bf6WeaponSpec.create({
        data: {
          id: 'hk433',
          name: 'M433',
          class: 'assaultrifle',
          rpm: 800,
          damages: [25],
          distances: [0],
          pellets: 1,
          magSize: 31,
          velocity: 630,
          version: '1',
          updatedAt: now,
        },
      });

      await service().saveCheck(first, now, { player: null });

      expect(
        await prisma.bf6Weapon.findUnique({ where: { id: 'wp_ar_m433' } }),
      ).toMatchObject({ specId: 'hk433' });
    });
  });

  describe('findByName', () => {
    it('stores the profile found as a check of a new player', async () => {
      const jack = profile(9n, [m433({ kills: 3, timeEquipped: 60 })], {
        userName: 'JackFrags',
      });
      const players = service(fakeGameTools({ byName: { JackFrags: jack } }));

      expect(
        await players.findByName(
          'JackFrags',
          'psn',
          Bf6PlayerSource.SEARCH,
          now,
        ),
      ).toEqual({ id: 9n, isNew: true });
      expect(await player(9n)).toMatchObject({
        name: 'JackFrags',
        platform: 'PSN',
        source: 'SEARCH',
        lastCheckedAt: now,
      });

      // known: not new, the source stays
      expect(
        await players.findByName(
          'JackFrags',
          'pc',
          Bf6PlayerSource.SEED,
          at(1),
        ),
      ).toEqual({ id: 9n, isNew: false });
      expect((await player(9n)).source).toBe('SEARCH');
      expect(
        await players.findByName('Nobody', 'pc', Bf6PlayerSource.SEED),
      ).toBeNull();
    });
  });

  describe('refreshDue', () => {
    const seed = async (
      id: bigint,
      tier: Bf6PriorityTier,
      nextCheckAt: Date,
      extra: Record<string, unknown> = {},
    ) =>
      prisma.bf6Player.create({
        data: {
          id,
          platform: Bf6Platform.PC,
          source: Bf6PlayerSource.SEED,
          priorityTier: tier,
          nextCheckAt,
          ...extra,
        },
      });

    it('checks by tier, then the longest due, skipping GONE and the not due', async () => {
      await seed(1n, 'MONTHLY', at(-50));
      await seed(2n, 'WEEKLY', at(-40));
      await seed(3n, 'DAILY', at(-1));
      await seed(4n, 'DAILY', at(-2));
      await seed(5n, 'NEW', at(-0.5));
      await seed(6n, 'GONE', at(-100));
      await seed(7n, 'NEW', at(1));
      const gameTools = fakeGameTools({
        profiles: [1n, 2n, 3n, 4n, 5n].map((id) => profile(id)),
      });

      const result = await service(gameTools).refreshDue({ limit: 10 }, now);

      expect(result).toEqual({ checked: 5, active: 0, failed: 0 });
      expect(
        vi.mocked(gameTools.getProfile).mock.calls.map(([id]) => id),
      ).toEqual([5n, 4n, 3n, 2n, 1n]);
    });

    it('stops at the limit and at the deadline', async () => {
      for (const id of [1n, 2n, 3n]) await seed(id, 'NEW', at(-1));
      const gameTools = fakeGameTools({
        profiles: [1n, 2n, 3n].map((id) => profile(id)),
      });

      expect(await service(gameTools).refreshDue({ limit: 2 }, now)).toEqual({
        checked: 2,
        active: 0,
        failed: 0,
      });
      expect(
        await service(gameTools).refreshDue(
          { limit: 10, deadline: Date.now() - 1 },
          now,
        ),
      ).toEqual({ checked: 0, active: 0, failed: 0 });
    });

    it('counts the active players', async () => {
      const players = service();
      await players.saveCheck(
        profile(1n, [m433({ kills: 1, timeEquipped: 60 })]),
        at(-30),
        {
          player: null,
        },
      );
      await prisma.bf6Player.update({
        where: { id: 1n },
        data: { nextCheckAt: at(-1) },
      });
      const gameTools = fakeGameTools({
        profiles: [profile(1n, [m433({ kills: 4, timeEquipped: 200 })])],
      });

      expect(await service(gameTools).refreshDue({ limit: 5 }, now)).toEqual({
        checked: 1,
        active: 1,
        failed: 0,
      });
      expect(await prisma.bf6PlayerWeaponSnapshot.count()).toBe(1);
    });

    it('backs off a player not found, and gives up after 5 times', async () => {
      await seed(1n, 'DAILY', at(-1));
      await seed(2n, 'WEEKLY', at(-1), { failures: 4 });

      const result = await service().refreshDue({ limit: 5 }, now);

      expect(result).toEqual({ checked: 0, active: 0, failed: 2 });
      const one = await player(1n);
      expect(one).toMatchObject({ failures: 1, priorityTier: 'DAILY' });
      expect(daysOf(one.nextCheckAt)).toBeCloseTo(1, 1);
      expect(await player(2n)).toMatchObject({
        failures: 5,
        priorityTier: 'GONE',
      });
    });

    it('stops when GameTools keeps refusing, the player still due', async () => {
      await seed(1n, 'NEW', at(-1));
      await seed(2n, 'NEW', at(-1));
      const gameTools = fakeGameTools({
        overrides: {
          getProfile: vi.fn().mockRejectedValue(new GameToolsRateLimitError()),
        },
      });

      expect(await service(gameTools).refreshDue({ limit: 5 }, now)).toEqual({
        checked: 0,
        active: 0,
        failed: 0,
      });
      expect(gameTools.getProfile).toHaveBeenCalledTimes(1);
      expect((await player(1n)).nextCheckAt).toEqual(at(-1));
    });

    it('checks again in an hour after an API error, stopping when GameTools is down', async () => {
      await seed(1n, 'NEW', at(-2));
      await seed(2n, 'NEW', at(-1));
      await seed(3n, 'NEW', at(-0.5));
      const getProfile = vi
        .fn()
        .mockRejectedValueOnce(new Error('bad answer'))
        .mockRejectedValueOnce(new GameToolsUnavailableError('down'));

      const result = await service(
        fakeGameTools({ overrides: { getProfile } }),
      ).refreshDue({ limit: 5 }, now);

      expect(result).toEqual({ checked: 0, active: 0, failed: 2 });
      expect(getProfile).toHaveBeenCalledTimes(2);
      for (const id of [1n, 2n]) {
        const stored = await player(id);
        expect(
          (stored.nextCheckAt.getTime() - now.getTime()) / HOUR_MS,
        ).toBeCloseTo(1, 1);
        expect(stored.failures).toBe(0);
      }
      expect((await player(3n)).nextCheckAt).toEqual(at(-0.5));
    });
  });

  it('deletes the changes before a time', async () => {
    const players = service();
    await players.saveCheck(
      profile(1n, [m433({ kills: 1, timeEquipped: 60 })]),
      at(-48),
      {
        player: null,
      },
    );
    await players.saveCheck(
      profile(1n, [m433({ kills: 2, timeEquipped: 120 })]),
      at(-24),
      {
        player: await player(1n),
      },
    );
    await players.saveCheck(
      profile(1n, [m433({ kills: 3, timeEquipped: 180 })]),
      now,
      {
        player: await player(1n),
      },
    );

    expect(await players.deleteSnapshotsBefore(at(-1))).toBe(1);
    expect(await prisma.bf6PlayerWeaponSnapshot.count()).toBe(1);
  });

  it('counts the players of each tier', async () => {
    const players = service();
    await players.enqueue(
      [1n, 2n].map((id) => ({ id, platform: Bf6Platform.PC })),
      Bf6PlayerSource.SEED,
      now,
    );
    await players.saveCheck(profile(3n), now, { player: null });

    expect(await players.countByTier()).toEqual({
      NEW: 2,
      DAILY: 1,
      WEEKLY: 0,
      MONTHLY: 0,
      GONE: 0,
    });
  });
});
