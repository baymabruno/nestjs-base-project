import { z } from 'zod';

// Sym.gg data of the Battlefield 6 weapons (SYMGG_DATA_URL): an object with
// one key per weapon codename, plus "info" with the version. Only the fields
// the application uses are kept.

// a number, or null for the "N/A" of the fields that do not apply
const optionalNumber = z.number().nullable().catch(null);

export const weaponSpecSchema = z.object({
  codename: z.string().min(1),
  displayname: z.string().min(1),
  // assaultrifle, carbine, smg, mg, dmr, boltaction, shotgun, secondary
  class: z.string(),
  rof: z.object({ RoF: z.number().positive() }),
  // damage along the distance: points (dists[i] meters, dmgs[i])
  damage: z.object({ dmgs: z.array(z.number()), dists: z.array(z.number()) }),
  pellets: z.number().int().positive(),
  mags: z.object({ MagSize: z.number().int() }),
  velocity: z.number(),
  reload: z.object({
    ReloadLeft: optionalNumber,
    ReloadEmpty: optionalNumber,
  }),
  deploy: z.object({ DeployTime: optionalNumber }),
  // spread and recoil (degrees); absent in a weapon, the indices leave it out
  spread: z
    .object({
      HIPStandBaseMin: optionalNumber,
      HIPBaseSpreadInc: optionalNumber,
      ADSStandBaseMin: optionalNumber,
      ADSBaseSpreadInc: optionalNumber,
      ADSRecoilAmount: optionalNumber,
      ADSRecoilDirectionVariation: optionalNumber,
    })
    .partial()
    .catch({}),
  ammo: z.string().nullish(),
});
export type WeaponSpec = z.infer<typeof weaponSpecSchema>;

export const symggInfoSchema = z.object({
  // e.g. "2.1.1.0"
  version: z.string(),
  // e.g. "13 OCT 2026"
  versionDate: z.string().nullish(),
});
export type SymggInfo = z.infer<typeof symggInfoSchema>;
