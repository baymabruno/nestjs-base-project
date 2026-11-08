import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { SymggClient } from '../symgg/symgg.client.js';
import { matchName } from '../weapons.js';

/**
 * Base attributes of the weapons (Sym.gg), stored in bf6_weapon_specs, and
 * the link of each weapon of the profiles to them (bf6_weapons.spec_id)
 */
@Injectable()
export class WeaponSpecsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly symgg: SymggClient,
  ) {}

  /**
   * Replaces the attributes with the current Sym.gg data and links the known
   * weapons to them; returns how many weapons the data has
   */
  async sync(now = new Date()): Promise<number> {
    const { info, weapons } = await this.symgg.getData();
    // the version and its date, e.g. "2.1.1.0 (13 OCT 2026)"
    const version = info.versionDate
      ? `${info.version} (${info.versionDate})`
      : info.version;

    await this.prisma.$transaction([
      this.prisma.bf6WeaponSpec.deleteMany(),
      this.prisma.bf6WeaponSpec.createMany({
        data: weapons.map((weapon) => ({
          id: weapon.codename,
          name: weapon.displayname,
          class: weapon.class,
          rpm: weapon.rof.RoF,
          damages: weapon.damage.dmgs,
          distances: weapon.damage.dists,
          pellets: weapon.pellets,
          magSize: weapon.mags.MagSize,
          velocity: weapon.velocity,
          reloadSeconds: weapon.reload.ReloadLeft,
          reloadEmptySeconds: weapon.reload.ReloadEmpty,
          deploySeconds: weapon.deploy.DeployTime,
          hipSpread: weapon.spread.HIPStandBaseMin ?? null,
          hipSpreadPerShot: weapon.spread.HIPBaseSpreadInc ?? null,
          adsSpread: weapon.spread.ADSStandBaseMin ?? null,
          adsSpreadPerShot: weapon.spread.ADSBaseSpreadInc ?? null,
          recoil: weapon.spread.ADSRecoilAmount ?? null,
          recoilVariation: weapon.spread.ADSRecoilDirectionVariation ?? null,
          ammo: weapon.ammo ?? null,
          version,
          updatedAt: now,
        })),
        skipDuplicates: true,
      }),
    ]);
    await this.linkWeapons();
    return weapons.length;
  }

  /** Links each weapon of the profiles to the attributes of the same name */
  async linkWeapons(): Promise<void> {
    const specs = await this.prisma.bf6WeaponSpec.findMany({
      select: { id: true, name: true },
    });
    const byName = new Map(
      specs.map((spec) => [matchName(spec.name), spec.id]),
    );
    const weapons = await this.prisma.bf6Weapon.findMany();

    await this.prisma.$transaction(
      weapons
        .map((weapon) => ({
          weapon,
          specId: byName.get(matchName(weapon.name)) ?? null,
        }))
        .filter(({ weapon, specId }) => weapon.specId !== specId)
        .map(({ weapon, specId }) =>
          this.prisma.bf6Weapon.update({
            where: { id: weapon.id },
            data: { specId },
          }),
        ),
    );
  }
}
