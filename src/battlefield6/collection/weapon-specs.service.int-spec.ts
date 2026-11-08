import {
  fakeSymgg,
  symggData,
  weaponSpec,
} from '../../../test/support/battlefield6-fakes.js';
import {
  createTestPrisma,
  resetDatabase,
} from '../../../test/support/database.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { WeaponSpecsService } from './weapon-specs.service.js';

const now = new Date('2026-11-07T12:00:00Z');

describe('WeaponSpecsService', () => {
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

  it('stores the attributes with the version of the data', async () => {
    expect(await new WeaponSpecsService(prisma, fakeSymgg()).sync(now)).toBe(2);

    expect(
      await prisma.bf6WeaponSpec.findUnique({ where: { id: 'hk433' } }),
    ).toEqual({
      id: 'hk433',
      name: 'M433',
      class: 'assaultrifle',
      rpm: 800,
      damages: [25, 25, 20, 20, 16.7],
      distances: [0, 21, 21, 75, 75],
      pellets: 1,
      magSize: 31,
      velocity: 630,
      reloadSeconds: 2.4,
      reloadEmptySeconds: 3,
      deploySeconds: 0.6,
      hipSpread: 2.4,
      hipSpreadPerShot: 0.65,
      adsSpread: 0.05,
      adsSpreadPerShot: 0.36,
      recoil: 0.67,
      recoilVariation: 41.4,
      ammo: '556x45mm NATO',
      version: '2.1.1.0 (13 OCT 2026)',
      updatedAt: now,
    });
  });

  it('stores no spread or recoil a weapon does not have', async () => {
    await new WeaponSpecsService(
      prisma,
      fakeSymgg({
        ...symggData,
        weapons: [
          weaponSpec({ codename: 'hk433', displayname: 'M433', spread: {} }),
        ],
      }),
    ).sync(now);

    expect(
      await prisma.bf6WeaponSpec.findUnique({ where: { id: 'hk433' } }),
    ).toMatchObject({
      hipSpread: null,
      hipSpreadPerShot: null,
      adsSpread: null,
      adsSpreadPerShot: null,
      recoil: null,
      recoilVariation: null,
    });
  });

  it('replaces the attributes and relinks the weapons by the name', async () => {
    await prisma.bf6Weapon.createMany({
      data: [
        { id: 'wp_ar_m433', name: 'M433', type: 'Assault Rifles' },
        // linked to a spec that leaves the data
        { id: 'wp_snp_cdx40', name: 'ELR-40', type: 'Rifles', specId: 'cdx40' },
        { id: 'wp_new', name: 'Unknown', type: 'Rifles' },
      ],
    });
    await new WeaponSpecsService(prisma, fakeSymgg()).sync(now);

    const renamed = fakeSymgg({
      info: { version: '2.2.0.0', versionDate: null },
      weapons: [
        symggData.weapons[0],
        weaponSpec({ codename: 'new', displayname: 'UNKNOWN' }),
      ],
    });
    expect(await new WeaponSpecsService(prisma, renamed).sync(now)).toBe(2);

    expect(
      (await prisma.bf6WeaponSpec.findMany({ orderBy: { id: 'asc' } })).map(
        (spec) => [spec.id, spec.version],
      ),
    ).toEqual([
      ['hk433', '2.2.0.0'],
      ['new', '2.2.0.0'],
    ]);
    expect(
      await prisma.bf6Weapon.findMany({
        select: { id: true, specId: true },
        orderBy: { id: 'asc' },
      }),
    ).toEqual([
      { id: 'wp_ar_m433', specId: 'hk433' },
      { id: 'wp_new', specId: 'new' },
      { id: 'wp_snp_cdx40', specId: null },
    ]);
  });
});
