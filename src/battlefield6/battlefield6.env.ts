import { z } from 'zod';

/**
 * Settings of Battlefield 6 (GameTools, Sym.gg and the collection of the
 * profiles), part of the settings of every process (config/env.validation.ts)
 */
export const battlefield6Env = {
  // GameTools Network API (https://api.gametools.network/docs): the profiles
  // of the players, the seasons and the Portal servers
  GAMETOOLS_API_URL: z.url().default('https://api.gametools.network'),
  // minimum time between requests (no documented limit: one per second)
  GAMETOOLS_REQUEST_INTERVAL_MS: z.coerce
    .number()
    .int()
    .nonnegative()
    .default(1000),
  // Sym.gg data of the weapons (fire rate, damage by distance...)
  SYMGG_DATA_URL: z
    .url()
    .default('https://sym.gg/legacy/pages/bf6/data/bf6.json'),
  // longest time of a collection run of Battlefield 6, in seconds: the
  // refreshes use the quota of a second per request, so a run every hour of
  // 55 minutes uses almost all of it (INGESTION_MAX_SECONDS is for Dota 2)
  BF6_MAX_SECONDS: z.coerce.number().int().min(30).max(3600).default(3300),
  // profiles checked by a collection run, at most (one a second: a run of
  // an hour checks about 3,500)
  BF6_PLAYERS_PER_RUN: z.coerce
    .number()
    .int()
    .min(1)
    .max(100_000)
    .default(3600),
  // hours between the checks of an active player (the daily tier); the
  // inactive ones are checked every week or every month
  BF6_REFRESH_HOURS: z.coerce.number().int().min(1).max(720).default(24),
  // prefix scan of the EA name directory (it goes through EA, which throttles
  // it far more than GameTools)
  BF6_DICTIONARY_SCAN: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  // minimum time between two name searches, in the whole system
  BF6_SEARCH_INTERVAL_MS: z.coerce.number().int().min(0).default(60_000),
  // wait of the name search after a refusal of EA
  BF6_SEARCH_COOLDOWN_MS: z.coerce.number().int().min(0).default(600_000),
  // names of the seed list looked up by a run, at most (each one takes a
  // request of the refreshes)
  BF6_SEED_NAMES_PER_RUN: z.coerce.number().int().min(0).default(100),
  // a weapon is ranked with at least these players and minutes in the window
  BF6_META_MIN_PLAYERS: z.coerce.number().int().min(1).default(20),
  BF6_META_MIN_MINUTES: z.coerce.number().int().min(1).default(300),
  // each run adds the owners of the Portal servers to the sample
  BF6_DISCOVER_SERVER_OWNERS: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  // worker (development): minutes between the collection runs
  BF6_INTERVAL_MINUTES: z.coerce.number().int().positive().default(60),
};
