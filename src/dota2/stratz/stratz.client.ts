import { HttpService } from '@nestjs/axios';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { Env } from '../../config/env.validation.js';

// positions 1 (carry) to 5 (hard support) and the ranks collected: Immortal
// only, the metrics of the site (the talents, items and lanes of STRATZ have
// only the bracket of Divine and Immortal together, DIVINE_IMMORTAL)
export const POSITIONS = [1, 2, 3, 4, 5] as const;
export const RANK_BRACKETS = { IMMORTAL: 8 } as const;

const dayRowSchema = z.object({
  // unix time (seconds) of the UTC day
  day: z.number().int(),
  heroId: z.number().int(),
  winCount: z.number().int(),
  matchCount: z.number().int(),
});

const laneRowSchema = z.object({
  // the opponent (or the partner) in the lane
  heroId2: z.number().int(),
  matchCount: z.number().int(),
  stompWinCount: z.number().int(),
  winCount: z.number().int(),
  drawCount: z.number().int(),
  lossCount: z.number().int(),
  stompLossCount: z.number().int(),
  // matches won
  matchWinCount: z.number().int(),
});

const talentRowSchema = z.object({
  abilityId: z.number().int(),
  matchCount: z.number().int(),
  winCount: z.number().int(),
});

// each alias of heroStats is a list (null for an unknown hero)
const responseSchema = <T extends z.ZodType>(row: T) =>
  z.object({
    data: z
      .object({ heroStats: z.record(z.string(), z.array(row).nullable()) })
      .nullish(),
    errors: z.array(z.object({ message: z.string() })).nullish(),
  });

const abilityNamesSchema = z.object({
  data: z
    .object({
      constants: z.object({
        abilities: z.array(
          z.object({
            id: z.number().int(),
            language: z.object({ displayName: z.string().nullish() }).nullish(),
          }),
        ),
      }),
    })
    .nullish(),
  errors: z.array(z.object({ message: z.string() })).nullish(),
});

const itemTimingRowSchema = z.object({
  itemId: z.number().int(),
  // minute of the first purchase
  time: z.number().int(),
  matchCount: z.number().int(),
  winCount: z.number().int(),
});

const startingItemRowSchema = z.object({
  itemId: z.number().int(),
  // 0: the first copy of the item
  instance: z.number().int(),
  // given by an ally instead of bought
  wasGiven: z.boolean(),
  matchCount: z.number().int(),
  winCount: z.number().int(),
});

// hero and position (0: every position) of a per hero query
interface Combo {
  heroId: number;
  position: number;
}

// aliases (hero and position) per request
const ALIASES_PER_REQUEST = 50;
const comboAlias = ({ heroId, position }: Combo) => `h${heroId}p${position}`;
// lowest matches of an item in a minute: STRATZ leaves out the cells under
// it (about 250 by default); 0 brings every item (see getRoleItemTimings)
const ITEM_MATCH_LIMIT = 0;
// the minutes of the first purchase are stored in buckets of 5 minutes
const ITEM_BUCKET_MINUTES = 5;
// items bought in fewer matches of a hero in a position are left out
const MIN_ITEM_MATCHES = 10;
const comboArgs = ({ heroId, position }: Combo, week?: number) =>
  `heroId: ${heroId}, bracketBasicIds: [DIVINE_IMMORTAL]` +
  (position ? `, positionIds: [POSITION_${position}]` : '') +
  (week ? `, week: ${week}` : '');

const DAY_SECONDS = 24 * 60 * 60;
// the weekly data of STRATZ (items, lanes) starts on Thursdays, 00:00 UTC
const THURSDAY = 4;
// weeks tried back from the current one, and heroes in the sample of each
const WEEKS_TRIED = 4;
const WEEK_SAMPLE = 10;

/** Start of the STRATZ week of the time (unix seconds): the Thursday before */
export const stratzWeek = (now: Date) => {
  const day = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const back = (now.getUTCDay() - THURSDAY + 7) % 7;
  return day / 1000 - back * DAY_SECONDS;
};
const combos = (heroIds: number[], positions: readonly number[]) =>
  heroIds.flatMap((heroId) =>
    positions.map((position) => ({ heroId, position })),
  );

export interface HeroTalentCount {
  heroId: number;
  /** 0: every position */
  position: number;
  abilityId: number;
  matches: number;
  wins: number;
}

export interface HeroRoleItemCount {
  heroId: number;
  position: number;
  itemId: number;
  matches: number;
  wins: number;
}

export interface HeroRoleItemTimingCount extends HeroRoleItemCount {
  minute: number;
}

/**
 * Item-minute rows of a hero in a position in buckets of ITEM_BUCKET_MINUTES,
 * at the average minute of the bucket; the items bought in fewer than
 * MIN_ITEM_MATCHES matches are left out
 */
function bucketTimings(
  combo: Combo,
  rows: z.infer<typeof itemTimingRowSchema>[],
): HeroRoleItemTimingCount[] {
  const itemMatches = new Map<number, number>();
  for (const row of rows) {
    itemMatches.set(
      row.itemId,
      (itemMatches.get(row.itemId) ?? 0) + row.matchCount,
    );
  }
  const buckets = new Map<
    string,
    { itemId: number; matches: number; wins: number; minutes: number }
  >();
  for (const row of rows) {
    if ((itemMatches.get(row.itemId) ?? 0) < MIN_ITEM_MATCHES) continue;
    const key = `${row.itemId}:${Math.floor(row.time / ITEM_BUCKET_MINUTES)}`;
    const bucket = buckets.get(key) ?? {
      itemId: row.itemId,
      matches: 0,
      wins: 0,
      minutes: 0,
    };
    bucket.matches += row.matchCount;
    bucket.wins += row.winCount;
    bucket.minutes += row.time * row.matchCount;
    buckets.set(key, bucket);
  }
  return [...buckets.values()]
    .filter((bucket) => bucket.matches > 0)
    .map((bucket) => ({
      ...combo,
      itemId: bucket.itemId,
      // an average of minutes of the bucket stays in it
      minute: Math.round(bucket.minutes / bucket.matches),
      matches: bucket.matches,
      wins: bucket.wins,
    }));
}

export interface HeroLaneCount {
  heroId: number;
  position: number;
  /** the opponent, or the partner (isWith) */
  heroId2: number;
  matches: number;
  stompWins: number;
  wins: number;
  draws: number;
  losses: number;
  stompLosses: number;
  /** matches won */
  matchWins: number;
}

export interface HeroPositionDay {
  /** the UTC day */
  day: Date;
  position: number;
  rankBracket: number;
  heroId: number;
  matches: number;
  wins: number;
}

/** The STRATZ API answered with errors */
export class StratzError extends Error {}

const alias = (position: number, bracket: string) => `p${position}_${bracket}`;

/**
 * STRATZ GraphQL API client (https://stratz.com/api). Only used for the hero
 * statistics by position, which OpenDota does not provide at scale.
 */
@Injectable()
export class StratzClient {
  private readonly url: string;
  private readonly token?: string;

  constructor(
    private readonly http: HttpService,
    config: ConfigService<Env, true>,
  ) {
    this.url = config.get('STRATZ_API_URL', { infer: true });
    this.token = config.get('STRATZ_API_TOKEN', { infer: true });
  }

  /** Whether STRATZ_API_TOKEN is set */
  get isConfigured(): boolean {
    return !!this.token;
  }

  /**
   * Matches and wins of each hero by day, position and rank (Immortal,
   * ranked All Pick) of the last days, in a single request. STRATZ keeps
   * about 15 days of daily totals (the hourly ones, only about 30 hours).
   */
  async getHeroPositionDays(days: number): Promise<HeroPositionDay[]> {
    const fields = POSITIONS.flatMap((position) =>
      Object.keys(RANK_BRACKETS).map(
        (bracket) =>
          `${alias(position, bracket)}: winDay(take: ${days}, positionIds: [POSITION_${position}], ` +
          `bracketIds: [${bracket}], gameModeIds: [ALL_PICK_RANKED], groupBy: HERO_ID) ` +
          `{ day heroId winCount matchCount }`,
      ),
    );
    const heroStats = await this.query(fields, dayRowSchema);

    return POSITIONS.flatMap((position) =>
      Object.entries(RANK_BRACKETS).flatMap(([bracket, rankBracket]) =>
        (heroStats[alias(position, bracket)] ?? []).map((row) => ({
          day: new Date(row.day * 1000),
          position,
          rankBracket,
          heroId: row.heroId,
          matches: row.matchCount,
          wins: row.winCount,
        })),
      ),
    );
  }

  /**
   * Matches and wins of each talent of the heroes in ranked Divine and
   * Immortal matches of the latest STRATZ week, in every position (0) and in
   * the given ones
   */
  async getHeroTalents(
    heroIds: number[],
    positions: readonly number[] = [0],
    week?: number,
  ): Promise<HeroTalentCount[]> {
    return this.perCombo(
      combos(heroIds, positions),
      (combo) =>
        `talent(${comboArgs(combo, week)}) { abilityId matchCount winCount }`,
      talentRowSchema,
      (combo, rows) =>
        rows.map((row) => ({
          ...combo,
          abilityId: row.abilityId,
          matches: row.matchCount,
          wins: row.winCount,
        })),
    );
  }

  /**
   * How the lanes of every hero in each position ended (latest STRATZ week),
   * against each opponent, or with each partner (isWith)
   */
  async getLaneOutcomes(
    heroIds: number[],
    isWith: boolean,
    week?: number,
  ): Promise<HeroLaneCount[]> {
    return this.perCombo(
      combos(heroIds, POSITIONS),
      (combo) =>
        `laneOutcome(${comboArgs(combo, week)}, isWith: ${isWith}) ` +
        `{ heroId2 matchCount stompWinCount winCount drawCount lossCount stompLossCount matchWinCount }`,
      laneRowSchema,
      (combo, rows) =>
        rows.map((row) => ({
          ...combo,
          heroId2: row.heroId2,
          matches: row.matchCount,
          stompWins: row.stompWinCount,
          wins: row.winCount,
          draws: row.drawCount,
          losses: row.lossCount,
          stompLosses: row.stompLossCount,
          matchWins: row.matchWinCount,
        })),
    );
  }

  /**
   * First purchase of each item, for every hero in each position (latest
   * STRATZ week), in buckets of 5 minutes: the minute of a bucket is the
   * average of its purchases. STRATZ gives one row per item and minute, about
   * 2,000 per hero and position; the buckets keep about a quarter of them.
   * The boots are not in this query (see getRoleBootTimings).
   */
  async getRoleItemTimings(
    heroIds: number[],
    week?: number,
  ): Promise<HeroRoleItemTimingCount[]> {
    return this.perCombo(
      combos(heroIds, POSITIONS),
      (combo) =>
        `itemFullPurchase(${comboArgs(combo, week)}, matchLimit: ${ITEM_MATCH_LIMIT}) ` +
        `{ itemId time matchCount winCount }`,
      itemTimingRowSchema,
      (combo, rows) => bucketTimings(combo, rows),
    );
  }

  /**
   * Boots of every hero in each position (latest STRATZ week): one row per
   * item, at the average minute of the first purchase (STRATZ gives the sum
   * of the seconds)
   */
  async getRoleBootTimings(
    heroIds: number[],
    week?: number,
  ): Promise<HeroRoleItemTimingCount[]> {
    return this.perCombo(
      combos(heroIds, POSITIONS),
      (combo) =>
        `itemBootPurchase(${comboArgs(combo, week)}) ` +
        `{ itemId time matchCount winCount }`,
      itemTimingRowSchema,
      (combo, rows) =>
        rows
          .filter((row) => row.matchCount >= MIN_ITEM_MATCHES)
          .map((row) => ({
            ...combo,
            itemId: row.itemId,
            minute: Math.round(row.time / row.matchCount / 60),
            matches: row.matchCount,
            wins: row.winCount,
          })),
    );
  }

  /**
   * Starting items bought (not given by an ally) by every hero in each
   * position (latest STRATZ week)
   */
  async getRoleStartingItems(
    heroIds: number[],
    week?: number,
  ): Promise<HeroRoleItemCount[]> {
    return this.perCombo(
      combos(heroIds, POSITIONS),
      (combo) =>
        `itemStartingPurchase(${comboArgs(combo, week)}) ` +
        `{ itemId instance wasGiven matchCount winCount }`,
      startingItemRowSchema,
      (combo, rows) =>
        rows
          .filter((row) => row.instance === 0 && !row.wasGiven)
          .map((row) => ({
            ...combo,
            itemId: row.itemId,
            matches: row.matchCount,
            wins: row.winCount,
          })),
    );
  }

  /** English names of the abilities and talents, with the values filled in */
  async getAbilityNames(): Promise<Map<number, string>> {
    const response = await this.post(
      '{ constants { abilities(language: ENGLISH) { id language { displayName } } } }',
    );
    const { data, errors } = abilityNamesSchema.parse(response);
    if (errors?.length || !data) {
      throw new StratzError(
        errors?.map((error) => error.message).join('; ') ?? 'Empty answer',
      );
    }
    return new Map(
      data.constants.abilities.flatMap((ability) =>
        ability.language?.displayName
          ? [[ability.id, ability.language.displayName]]
          : [],
      ),
    );
  }

  /**
   * The latest STRATZ week with the items (starting items), the lanes or the
   * talents computed: STRATZ fills a week days after it ends, and until then answers
   * nothing or a few rows for it. Tries the current week and the 3 before, in
   * a single request with a sample of the heroes, and picks the latest one
   * with at least half of the rows of the fullest of them (a week still
   * filling up has far fewer). Undefined: none (STRATZ default, the current
   * week).
   */
  async latestWeek(
    heroIds: number[],
    kind: 'items' | 'lanes' | 'talents',
    now = new Date(),
  ): Promise<number | undefined> {
    const sample = heroIds.slice(0, WEEK_SAMPLE);
    if (sample.length === 0) return undefined;
    const current = stratzWeek(now);
    const weeks = Array.from(
      { length: WEEKS_TRIED },
      (_, index) => current - index * 7 * DAY_SECONDS,
    );
    // the field of each kind, with the week and every position
    const probes = {
      items: (args: string) => `itemStartingPurchase(${args}) { itemId }`,
      lanes: (args: string) =>
        `laneOutcome(${args}, isWith: false) { heroId2 }`,
      talents: (args: string) => `talent(${args}) { abilityId }`,
    };
    const field = (heroId: number, week: number) =>
      `w${week}h${heroId}: ${probes[kind](comboArgs({ heroId, position: 0 }, week))}`;
    const heroStats = await this.query(
      weeks.flatMap((week) => sample.map((heroId) => field(heroId, week))),
      z.object({}).loose(),
    );
    const rows = weeks.map((week) =>
      sample.reduce(
        (sum, heroId) => sum + (heroStats[`w${week}h${heroId}`]?.length ?? 0),
        0,
      ),
    );
    const fullest = Math.max(...rows);
    if (fullest === 0) return undefined;
    return weeks.find((_, index) => rows[index] * 2 >= fullest);
  }

  /**
   * Runs a heroStats field for each combo, ALIASES_PER_REQUEST at a time;
   * the rows of each combo are mapped as they arrive, so the raw answers are
   * not kept in memory
   */
  private async perCombo<T extends z.ZodType, R>(
    list: Combo[],
    field: (combo: Combo) => string,
    row: T,
    map: (combo: Combo, rows: z.infer<T>[]) => R[],
  ): Promise<R[]> {
    const results: R[] = [];
    for (let i = 0; i < list.length; i += ALIASES_PER_REQUEST) {
      const batch = list.slice(i, i + ALIASES_PER_REQUEST);
      const heroStats = await this.query(
        batch.map((combo) => `${comboAlias(combo)}: ${field(combo)}`),
        row,
      );
      for (const combo of batch) {
        results.push(...map(combo, heroStats[comboAlias(combo)] ?? []));
      }
    }
    return results;
  }

  /** Runs the heroStats fields; the answer has one list per alias */
  private async query<T extends z.ZodType>(fields: string[], row: T) {
    const response = await this.post(`{ heroStats { ${fields.join(' ')} } }`);

    const { data, errors } = responseSchema(row).parse(response);
    if (errors?.length || !data) {
      throw new StratzError(
        errors?.map((error) => error.message).join('; ') ?? 'Empty answer',
      );
    }
    return data.heroStats as Record<string, z.infer<T>[] | null>;
  }

  private async post(query: string): Promise<unknown> {
    const response = await this.http.axiosRef.post<unknown>(
      this.url,
      { query },
      {
        headers: {
          Authorization: `Bearer ${this.token}`,
          // required by STRATZ for API requests
          'User-Agent': 'STRATZ_API',
        },
      },
    );
    return response.data;
  }
}
