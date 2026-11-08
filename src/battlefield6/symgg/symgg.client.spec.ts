import { HttpService } from '@nestjs/axios';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { InternalAxiosRequestConfig } from 'axios';
import { Env } from '../../config/env.validation.js';
import { SymggClient } from './symgg.client.js';

const URL = 'https://sym.test/bf6.json';

const hk433 = {
  codename: 'hk433',
  displayname: 'M433',
  class: 'assaultrifle',
  velocity: 630,
  rof: { RoF: 830.769, BurstRoF: 830.769 },
  mags: { MagSize: 31, NumMags: 7 },
  pellets: 1,
  ammo: '556x45mm NATO',
  reload: { ReloadLeft: 2.384, ReloadEmpty: 'N/A', ReloadThrs: 0.59 },
  deploy: { DeployTime: 0.633334 },
  damage: { dmgs: [25, 25, 20], dists: [0, 21, 21] },
  spread: {
    HIPStandBaseMin: 2.4,
    HIPBaseSpreadInc: 0.65,
    ADSStandBaseMin: 0.05,
    ADSBaseSpreadInc: 0.36,
    ADSRecoilAmount: 0.67,
    ADSRecoilDirectionVariation: 41.4,
    // the fields not used are dropped
    HIPStandBaseMax: 7,
  },
};

describe('SymggClient', () => {
  let requests: InternalAxiosRequestConfig[];
  let data: unknown;

  const createClient = () => {
    const instance = axios.create({
      adapter: async (config) => {
        requests.push(config);
        return { data, status: 200, statusText: '', headers: {}, config };
      },
    });
    const config = new ConfigService({ SYMGG_DATA_URL: URL }) as ConfigService<
      Env,
      true
    >;
    return new SymggClient(new HttpService(instance), config);
  };

  beforeEach(() => {
    requests = [];
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads the version and the weapons', async () => {
    data = {
      info: { version: '2.1.1.0', versionDate: '13 OCT 2026' },
      hk433,
    };

    const result = await createClient().getData();

    expect(requests[0].url).toBe(URL);
    expect(result.info).toEqual({
      version: '2.1.1.0',
      versionDate: '13 OCT 2026',
    });
    expect(result.weapons).toEqual([
      {
        codename: 'hk433',
        displayname: 'M433',
        class: 'assaultrifle',
        rof: { RoF: 830.769 },
        damage: { dmgs: [25, 25, 20], dists: [0, 21, 21] },
        pellets: 1,
        mags: { MagSize: 31 },
        velocity: 630,
        // "N/A" becomes null
        reload: { ReloadLeft: 2.384, ReloadEmpty: null },
        deploy: { DeployTime: 0.633334 },
        spread: {
          HIPStandBaseMin: 2.4,
          HIPBaseSpreadInc: 0.65,
          ADSStandBaseMin: 0.05,
          ADSBaseSpreadInc: 0.36,
          ADSRecoilAmount: 0.67,
          ADSRecoilDirectionVariation: 41.4,
        },
        ammo: '556x45mm NATO',
      },
    ]);
  });

  it('keeps a weapon without spread data, with none', async () => {
    const { spread: _spread, ...withoutSpread } = hk433;
    data = { info: { version: '2.1.1.0' }, hk433: withoutSpread };

    const { weapons } = await createClient().getData();

    expect(weapons[0].spread).toEqual({});
  });

  it('skips a weapon in an unexpected format, keeping the others', async () => {
    data = {
      info: { version: '2.1.1.0' },
      hk433,
      broken: { codename: 'broken', displayname: 'Broken' },
    };

    const { weapons } = await createClient().getData();

    expect(weapons.map((weapon) => weapon.codename)).toEqual(['hk433']);
    expect(Logger.prototype.warn).toHaveBeenCalledWith(
      'Sym.gg weapon broken skipped: unexpected format',
    );
  });

  it('rejects data without the version', async () => {
    data = { hk433 };

    await expect(createClient().getData()).rejects.toThrow();
  });
});
