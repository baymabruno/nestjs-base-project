import { GameToolsClient } from '../../src/battlefield6/gametools/gametools.client.js';
import type {
  NameSearch,
  PlayerProfile,
  WeaponStat,
} from '../../src/battlefield6/gametools/gametools.schemas.js';
import { RateLimiterService } from '../../src/battlefield6/gametools/rate-limiter.service.js';
import {
  SymggClient,
  SymggData,
} from '../../src/battlefield6/symgg/symgg.client.js';
import type { WeaponSpec } from '../../src/battlefield6/symgg/symgg.schemas.js';

/** A weapon of a profile: zero totals unless given */
export const weaponStat = (
  overrides: Partial<WeaponStat> & Pick<WeaponStat, 'id' | 'name'>,
): WeaponStat => ({
  type: 'Assault Rifles',
  image: `https://cdn.test/${overrides.id}.webp`,
  kills: 0,
  damage: 0,
  headshotKills: 0,
  shotsFired: 0,
  shotsHit: 0,
  timeEquipped: 0,
  hipfireKills: 0,
  scopedKills: 0,
  multiKills: 0,
  spawns: 0,
  ...overrides,
});

export const m433 = (overrides: Partial<WeaponStat> = {}) =>
  weaponStat({ id: 'wp_ar_m433', name: 'M433', ...overrides });

export const elr40 = (overrides: Partial<WeaponStat> = {}) =>
  weaponStat({
    id: 'wp_snp_cdx40',
    name: 'ELR-40',
    type: 'Rifles',
    ...overrides,
  });

/** A profile: the totals since the start; kills sum the weapons unless given */
export const profile = (
  id: bigint,
  weapons: WeaponStat[] = [],
  overrides: Partial<PlayerProfile> = {},
): PlayerProfile => ({
  id,
  userId: id + 1000n,
  userName: null,
  kills: weapons.reduce((sum, weapon) => sum + weapon.kills, 0),
  weapons,
  ...overrides,
});

/** The seasons GameTools lists: 1 to 4 ended, so Season5 is the current one */
export const pastSeasons = {
  seasons: [
    {
      name: 'Season3',
      validUntil: {
        start: { seconds: Date.parse('2026-05-12T00:00:00Z') / 1000 },
        end: { seconds: Date.parse('2026-07-21T00:00:00Z') / 1000 },
      },
    },
    {
      name: 'Season4',
      validUntil: {
        start: { seconds: Date.parse('2026-07-21T00:00:00Z') / 1000 },
        end: { seconds: Date.parse('2026-10-13T12:00:00Z') / 1000 },
      },
    },
    {
      // ranked seasons are left out
      name: 'CompetitiveSeason4',
      validUntil: {
        start: { seconds: Date.parse('2026-07-21T00:00:00Z') / 1000 },
        end: { seconds: Date.parse('2026-12-01T00:00:00Z') / 1000 },
      },
    },
  ],
};

/** A name of the EA directory search */
export const found = (
  personaId: bigint,
  name: string,
  platform = 'pc',
): NameSearch['results'][number] => ({
  personaId,
  nucleusId: personaId + 1000n,
  name,
  platform,
});

/** GameTools client answering from the given profiles (by id and by name) */
export const fakeGameTools = ({
  profiles = [],
  byName = {},
  owners = [],
  names = {},
  overrides = {},
}: {
  profiles?: PlayerProfile[];
  byName?: Record<string, PlayerProfile>;
  owners?: {
    personaId: bigint;
    nucleusId?: bigint | null;
    platform?: string | null;
  }[];
  /** answers of the name search, by term (none: no names) */
  names?: Record<string, NameSearch['results']>;
  overrides?: Partial<Record<keyof GameToolsClient, unknown>>;
} = {}) =>
  ({
    getProfile: vi.fn(
      async (id: bigint) =>
        profiles.find((profile) => profile.id === id) ?? null,
    ),
    findPlayer: vi.fn(async (name: string) => byName[name] ?? null),
    searchNames: vi.fn(async (term: string) => names[term] ?? []),
    getPastSeasons: vi.fn(async () => pastSeasons),
    getServers: vi.fn(async () => ({
      servers: [...owners.map((owner) => ({ owner })), { owner: null }],
    })),
    ...overrides,
  }) as unknown as GameToolsClient;

/** Rate limiter that never waits, recording the calls */
export const fakeLimiter = () =>
  ({
    acquire: vi.fn(async () => true),
    coolDown: vi.fn(async () => undefined),
  }) as unknown as RateLimiterService & {
    acquire: ReturnType<typeof vi.fn>;
    coolDown: ReturnType<typeof vi.fn>;
  };

/** A Sym.gg weapon */
export const weaponSpec = (
  overrides: Partial<WeaponSpec> & Pick<WeaponSpec, 'codename' | 'displayname'>,
): WeaponSpec => ({
  class: 'assaultrifle',
  rof: { RoF: 800 },
  damage: { dmgs: [25, 25, 20, 20, 16.7], dists: [0, 21, 21, 75, 75] },
  pellets: 1,
  mags: { MagSize: 31 },
  velocity: 630,
  reload: { ReloadLeft: 2.4, ReloadEmpty: 3 },
  deploy: { DeployTime: 0.6 },
  spread: {
    HIPStandBaseMin: 2.4,
    HIPBaseSpreadInc: 0.65,
    ADSStandBaseMin: 0.05,
    ADSBaseSpreadInc: 0.36,
    ADSRecoilAmount: 0.67,
    ADSRecoilDirectionVariation: 41.4,
  },
  ammo: '556x45mm NATO',
  ...overrides,
});

export const symggData: SymggData = {
  info: { version: '2.1.1.0', versionDate: '13 OCT 2026' },
  weapons: [
    weaponSpec({ codename: 'hk433', displayname: 'M433' }),
    weaponSpec({
      codename: 'cdx40',
      displayname: 'ELR-40',
      class: 'boltaction',
      rof: { RoF: 35 },
      damage: { dmgs: [80, 80, 100], dists: [0, 50, 75] },
    }),
  ],
};

/** Sym.gg client answering with fixed data */
export const fakeSymgg = (data: SymggData = symggData) =>
  ({ getData: vi.fn(async () => data) }) as unknown as SymggClient;
