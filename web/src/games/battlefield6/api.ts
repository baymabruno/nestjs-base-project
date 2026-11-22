// Client of the Battlefield 6 routes of the API (/api/v1/battlefield-6), used
// on the server (Server Components)

import { API_URL, ApiError, get, query, required, type Tier } from "@/lib/api";

const BASE = "/battlefield-6";

export interface Season {
  /** e.g. Season5 */
  name: string;
  number: number;
  startedAt: string;
}

/** The windows of the meta: the changes of the last 24 hours or 7 days */
export const WINDOWS = [
  { value: "total", label: "Base atual" },
  { value: "24h", label: "24 horas" },
  { value: "7d", label: "7 dias" },
] as const;

/** The period of a window in a sentence: "nos últimos 7 dias" */
export const windowPhrase = (window: MetaWindow) =>
  window === "total"
    ? "no total das contas"
    : window === "24h"
      ? "nas últimas 24 horas"
      : "nos últimos 7 dias";

/** The period of a window in a label: "Últimos 7 dias" */
export const windowName = (window: MetaWindow) =>
  window === "total"
    ? "Total das contas"
    : window === "24h"
      ? "Últimas 24 h"
      : "Últimos 7 dias";

/** The window of the page when the URL has none */
export const DEFAULT_WINDOW = "total";
export type MetaWindow = (typeof WINDOWS)[number]["value"];

/** The ranges: short under 15 m, medium 15 to 49 m, long from 50 m */
export const RANGES = [
  { value: "short", label: "Curto", meters: 10, hint: "até 15 m" },
  { value: "medium", label: "Médio", meters: 35, hint: "15 a 50 m" },
  { value: "long", label: "Longo", meters: 75, hint: "50 m ou mais" },
] as const;
export type Range = (typeof RANGES)[number]["value"];

export const rangeLabel = (range: Range) =>
  RANGES.find((item) => item.value === range)!.label;

export interface RangeStat {
  /** share of the use of the weapon in this range */
  share: number;
  /** share of the weapon in the time of all the weapons in this range */
  usageRate: number;
  /** 0 to 99 among the weapons ranked in this range; null: not ranked */
  score: number | null;
  tier: Tier | null;
  /** time to kill at the distance of the range (ms) */
  ttk: number | null;
}

export interface Weapon {
  /** GameTools id, e.g. wp_ar_m433 */
  id: string;
  /** name in the URL, e.g. m433 */
  slug: string;
  name: string;
  /** GameTools type, e.g. "Assault Rifles" */
  type: string;
  image: string | null;
  /** players that used it 3 minutes or more in the window */
  players: number;
  /** those players / players active in the window */
  pickRate: number;
  /** minutes equipped in the window, summed */
  minutes: number;
  /** share of the time equipped of all the weapons */
  usageRate: number;
  kills: number;
  kpm: number;
  /** kills per minute pulled toward the average (small samples) */
  adjustedKpm: number;
  dpm: number;
  accuracy: number | null;
  headshotRate: number | null;
  /** enough players and minutes to be ranked */
  significant: boolean;
  /** 0 to 99; null: not ranked */
  score: number | null;
  tier: Tier | null;
  rpm: number | null;
  magSize: number | null;
  /** time to kill at 10 meters (ms); null: shotguns or unknown */
  ttk: number | null;
  /** kills without aiming ÷ kills; null: no kills */
  hipfireRate?: number | null;
  /** the range of the weapon aiming (its effective range) */
  rangeClass?: Range;
  /** missing in an answer cached before the ranges existed */
  ranges?: Record<Range, RangeStat>;
  /** kills ÷ lives with the weapon; null: unknown */
  killsPerLife?: number | null;
  /** multikills ÷ kills */
  multiKillRate?: number | null;
  /** handling, 0 to 100 among all the weapons */
  indices?: {
    hipfire: number | null;
    precision: number | null;
    control: number | null;
  };
}

interface WindowInfo {
  window: MetaWindow;
  /** never before the start of the season */
  windowStart: string | null;
  windowEnd: string | null;
  season: Season | null;
  /** version of the Sym.gg data, e.g. "2.1.1.0 (13 OCT 2026)" */
  specsVersion: string | null;
}

export interface Weapons extends WindowInfo {
  /** when the meta was calculated (null: no change in the window) */
  updatedAt: string | null;
  /**
   * when the last collection finished (null: none yet); missing in an answer
   * cached before the field existed
   */
  lastCollectionAt?: string | null;
  /** players in the sample, and those checked at least once (idem) */
  sample?: { players: number; checked: number };
  /** players active in the window */
  players: number;
  /** players and minutes a weapon needs to be ranked */
  minPlayers: number;
  minMinutes: number;
  /** the ranked ones by score, then the others by minutes */
  weapons: Weapon[];
}

/** Levels gained by a build or an attachment (positive is better) */
export type LoadoutAttribute =
  | "recoil"
  | "ads"
  | "hipfire"
  | "range"
  | "magazine"
  | "mobility";
export type LoadoutImpact = Partial<Record<LoadoutAttribute, number>>;

/** A recommended build (Pick 100: at most 100 points) */
export interface Loadout {
  /** principal or alternativa */
  kind: string;
  title: string;
  focus: string;
  totalPoints: number;
  /** magazine of the build (null: unknown) */
  magSize: number | null;
  impact: LoadoutImpact;
  attachments: {
    slot: string;
    /** the name in Portuguese */
    name: string;
    /** the name in the game (English) */
    original?: string;
    points: number;
    impact: LoadoutImpact;
    why: string;
  }[];
}

/** An attachment the weapon accepts (the "Customizar" tab) */
export interface Attachment {
  slot: string;
  id: string;
  /** the name in Portuguese */
  name: string;
  /** the name in the game (English) */
  original: string;
  points: number;
  impact: LoadoutImpact;
  /** rounds of a magazine (null: not a magazine) */
  magSize: number | null;
  /** the choice of a required slot on a bare weapon */
  default: boolean;
  /** a mount shared by several slots: one of them at most */
  mount: string | null;
  /** what the game says about being seen */
  note: string | null;
}

export interface WeaponDetails extends WindowInfo {
  /** null: nobody used it in the window */
  weapon: Weapon | null;
  name: string;
  type: string;
  image: string | null;
  /** farthest distance with as few shots to kill as up close */
  range?: { effective: number | null; class: Range };
  specs: {
    class: string;
    rpm: number;
    magSize: number;
    pellets: number;
    velocity: number;
    reloadSeconds: number | null;
    reloadEmptySeconds: number | null;
    deploySeconds: number | null;
    ammo: string | null;
    damage: { meters: number; damage: number }[];
    /** shots: shots to kill (STK); null for shotguns */
    ttk: { meters: number; ms: number | null; shots?: number | null }[];
    /** 0 to 100 by the place among all the weapons */
    indices?: {
      hipfire: number | null;
      precision: number | null;
      control: number | null;
    };
  } | null;
  /** the recommended builds; missing in an answer cached before they existed */
  loadouts?: Loadout[];
  /** every attachment of the weapon, by slot (older APIs: absent) */
  attachments?: Attachment[];
}

export type PriorityTier = "NEW" | "DAILY" | "WEEKLY" | "MONTHLY" | "GONE";

export interface Player {
  id: string;
  name: string | null;
  platform: "PC" | "PSN" | "XBOX";
  /** how often the player is checked */
  tier: PriorityTier;
  lastCheckedAt: string | null;
  /** last check whose kills had changed */
  lastActiveAt: string | null;
}

export interface PlayerWeapon {
  id: string;
  slug: string;
  name: string;
  type: string;
  image: string | null;
  minutes: number;
  kills: number;
  kpm: number;
  accuracy: number | null;
  headshotRate: number | null;
}

export interface PlayerDetails {
  player: Player;
  /** the changes of the last 7 days */
  recent: PlayerWeapon[];
  /** the totals of the profile */
  total: PlayerWeapon[];
}

export const PLATFORMS = [
  { value: "pc", label: "PC (nome EA)" },
  { value: "psn", label: "PlayStation" },
  { value: "xboxseries", label: "Xbox" },
] as const;
export type Platform = (typeof PLATFORMS)[number]["value"];

export function getWeapons(window: MetaWindow): Promise<Weapons> {
  return required(`${BASE}/weapons?${query({ window })}`);
}

/** A weapon by the name in the URL (or the id); null when unknown */
export async function getWeapon(
  slug: string,
  window: MetaWindow,
): Promise<WeaponDetails | null> {
  if (!/^[a-z0-9_-]{1,64}$/.test(slug)) return null;
  try {
    return await get<WeaponDetails>(
      `${BASE}/weapons/${slug}?${query({ window })}`,
    );
  } catch (error) {
    if (error instanceof ApiError && error.message.includes(" 404 ")) {
      return null;
    }
    throw error;
  }
}

/** The range of the URL (?range=short); none: all the ranges */
export const parseRange = (
  value: string | string[] | undefined,
): Range | undefined => {
  const raw = Array.isArray(value) ? value[0] : value;
  return RANGES.find((item) => item.value === raw)?.value;
};

/** The window of the URL (?window=24h); the current base by default */
export const parseWindow = (
  value: string | string[] | undefined,
): MetaWindow => {
  const raw = Array.isArray(value) ? value[0] : value;
  return WINDOWS.find((item) => item.value === raw)?.value ?? DEFAULT_WINDOW;
};

/** A player of the sample; null when it is not in it */
export async function getPlayer(id: string): Promise<PlayerDetails | null> {
  if (!/^\d{1,19}$/.test(id)) return null;
  try {
    return await get<PlayerDetails>(`${BASE}/players/${id}`);
  } catch (error) {
    if (error instanceof ApiError && error.message.includes(" 404 ")) {
      return null;
    }
    throw error;
  }
}

/**
 * Finds a player by the exact name (the API stores the profile: the player
 * enters the sample). Never cached: each search is a lookup. Null when no
 * player has the name; "limited" after too many searches; "queued" when
 * GameTools did not answer and the API queued the name for the next
 * collection.
 */
export async function searchPlayer(
  name: string,
  platform: Platform,
): Promise<Player | null | "limited" | "queued"> {
  const path = `${BASE}/players/search?${query({ name, platform })}`;
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/v1${path}`, { cache: "no-store" });
  } catch (error) {
    throw new ApiError(`API unavailable: ${(error as Error).message}`);
  }
  if (response.status === 404) return null;
  if (response.status === 429) return "limited";
  if (response.status === 503) return "queued";
  if (!response.ok) {
    throw new ApiError(`API answered ${response.status} for ${path}`);
  }
  return (await response.json()) as Player;
}

/** Names of the weapon types of GameTools, and their tabs */
export const WEAPON_TYPES = [
  { value: "assault-rifles", type: "Assault Rifles", label: "Fuzis de assalto" },
  { value: "carbines", type: "Carbines", label: "Carabinas" },
  { value: "smgs", type: "SMG-PDWs", label: "Submetralhadoras" },
  { value: "lmgs", type: "Machine Guns", label: "Metralhadoras" },
  { value: "dmrs", type: "DMRs", label: "DMRs" },
  { value: "snipers", type: "Rifles", label: "Rifles de precisão" },
  { value: "shotguns", type: "Shotguns", label: "Escopetas" },
  { value: "pistols", type: "Pistols", label: "Pistolas" },
] as const;

/** Label of a GameTools type, e.g. "Assault Rifles" -> "Fuzis de assalto" */
export const typeLabel = (type: string) =>
  WEAPON_TYPES.find((item) => item.type === type)?.label ?? type;
