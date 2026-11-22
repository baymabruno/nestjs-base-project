import { z } from 'zod';

/** Days kept of the STRATZ data by role: the longest period of the site */
export const POSITION_DAYS = 14;

/**
 * Settings of Dota 2 (OpenDota, STRATZ and the collection of the matches),
 * part of the settings of every process (config/env.validation.ts)
 */
export const dota2Env = {
  // OpenDota API (https://docs.opendota.com)
  OPENDOTA_API_URL: z.url().default('https://api.opendota.com/api'),
  // optional: raises the request limits (paid plan)
  OPENDOTA_API_KEY: z
    .string()
    .optional()
    .transform((value) => value || undefined),
  // minimum time between requests; 1100ms stays under 60 requests/minute
  OPENDOTA_REQUEST_INTERVAL_MS: z.coerce
    .number()
    .int()
    .nonnegative()
    .default(1100),
  // STRATZ API (https://stratz.com/api): hero statistics by position
  STRATZ_API_URL: z.url().default('https://api.stratz.com/graphql'),
  // optional: without it the statistics by role are not collected
  STRATZ_API_TOKEN: z
    .string()
    .optional()
    .transform((value) => value || undefined),
  // hours between the requests for the statistics by role
  STRATZ_INTERVAL_HOURS: z.coerce.number().int().positive().default(6),
  // complete days of the statistics by role fetched again by each collection
  // (./setup.sh import dota2 <period>); the days older than 14 are always
  // deleted
  STRATZ_DAYS: z.coerce
    .number()
    .int()
    .min(1)
    .max(POSITION_DAYS)
    .default(POSITION_DAYS),
  // window of the public matches: those of the last hours count, and the
  // older ones are deleted every hour (pro matches: the whole current patch)
  PUBLIC_WINDOW_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  // minutes between the requests for the latest pro and public matches
  PRO_MATCHES_INTERVAL_MINUTES: z.coerce.number().int().positive().default(15),
  PUBLIC_MATCHES_INTERVAL_MINUTES: z.coerce
    .number()
    .int()
    .positive()
    .default(5),
  // minimum average rank of the public matches (tens: 7 Divine, 8 Immortal):
  // 75, the highest average OpenDota reports, keeps only Immortal (Divine 5
  // and Immortal), as the 7000+ MMR of Dota2ProTracker
  PUBLIC_MIN_RANK_TIER: z.coerce.number().int().min(10).max(80).default(75),
  // minutes between the statistics updates
  STATS_INTERVAL_MINUTES: z.coerce.number().int().positive().default(15),
  // match details requested per minute, at most
  DETAILS_PER_MINUTE: z.coerce.number().int().positive().default(30),
  // daily OpenDota requests kept for the match lists
  OPENDOTA_DAILY_RESERVE: z.coerce.number().int().nonnegative().default(150),
};
