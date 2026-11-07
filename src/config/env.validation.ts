import { LogLevel } from '@nestjs/common';
import { createPrivateKey, createPublicKey, KeyObject } from 'crypto';
import { z } from 'zod';

export const LOG_LEVELS: LogLevel[] = [
  'verbose',
  'debug',
  'log',
  'warn',
  'error',
  'fatal',
];

// PEM keys are stored base64 encoded, so they fit in a single .env line
const base64Pem = z
  .string()
  .min(1)
  .transform((value) => Buffer.from(value, 'base64').toString('utf8'));

const keyOrNull = (load: () => KeyObject) => {
  try {
    return load();
  } catch {
    return null;
  }
};

// settings of every process: the API, the worker and the collection job
const commonEnv = {
  APP_ENVIRONMENT: z.string().default('develop'),
  PORT: z.coerce.number().int().positive().default(3000),
  SWAGGER: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  LOG_LEVEL: z.enum(LOG_LEVELS as [LogLevel, ...LogLevel[]]).default('log'),
  // comma separated list, e.g. "https://app.example.com,https://admin.example.com"
  CORS_ORIGINS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  // Express "trust proxy": "false", "true", the number of proxies in front
  // of the app (e.g. "1") or a list of trusted addresses/subnets
  TRUST_PROXY: z
    .string()
    .default('false')
    .transform((value): boolean | number | string => {
      if (value === 'true' || value === 'false') return value === 'true';
      return /^\d+$/.test(value) ? Number(value) : value;
    }),
  // PostgreSQL connection, e.g. postgresql://user:password@host:5432/database
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\/.+/, 'must be a postgresql:// connection URL'),
  // optional: certificate (PEM, base64) of the authority that signs the
  // database certificate; when set, the app connects only over TLS checking
  // the server with it (e.g. the Supabase root CA)
  DATABASE_CA_CERT: z
    .string()
    .optional()
    .transform((value) =>
      value ? Buffer.from(value, 'base64').toString('utf8') : undefined,
    )
    .pipe(
      z
        .string()
        .includes('BEGIN CERTIFICATE', {
          message: 'must be a base64 encoded certificate (PEM)',
        })
        .optional(),
    ),
  // optional: connection used only by the migrations (prisma.config.ts), when
  // DATABASE_URL goes through a pooler in transaction mode (e.g. Supabase)
  DIRECT_URL: z
    .string()
    .optional()
    .transform((value) => value || undefined)
    .pipe(
      z
        .string()
        .regex(
          /^postgres(ql)?:\/\/.+/,
          'must be a postgresql:// connection URL',
        )
        .optional(),
    ),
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
  // ---- Battlefield 6 ----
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
  // secret of GET /api/v1/<game>/ingestion/run, the collection run by a scheduler
  // instead of the worker; empty: the route is disabled
  INGESTION_TOKEN: z
    .string()
    .optional()
    .transform((value) => value || undefined)
    .pipe(z.string().min(32, 'must have at least 32 characters').optional()),
  // longest time a run of the route spends (it stops fetching match details
  // then); keep it under the request timeout of the scheduler and the host
  INGESTION_MAX_SECONDS: z.coerce.number().int().min(30).max(3600).default(240),
  // "false": the routes that start a collection (GET /api/v1/<game>/
  // ingestion/run) answer 404 and start nothing, so a call by mistake never
  // runs one here (e.g. the API on Cloud Run, while the collection runs on
  // another server). The other ingestion routes keep working
  INGESTION_RUN_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  // Cloud Run job that runs the collection started by the route, e.g.
  // projects/<project>/locations/<region>/jobs/dota-metrics-ingest (see
  // docs/CLOUD-RUN.md); empty: the API runs it in its own process
  INGESTION_JOB: z
    .string()
    .optional()
    .transform((value) => value || undefined)
    .pipe(
      z
        .string()
        .regex(
          /^projects\/[^/]+\/locations\/[^/]+\/jobs\/[^/]+$/,
          'must be projects/<project>/locations/<region>/jobs/<job>',
        )
        .optional(),
    ),
  // address of the website: after each statistics refresh, the collection
  // clears its cache (POST <SITE_URL>/api/revalidate, with INGESTION_TOKEN);
  // empty: the cache only expires (15 minutes)
  SITE_URL: z
    .string()
    .optional()
    .transform((value) => value || undefined)
    .pipe(z.url().optional()),
  THROTTLE_TTL: z.coerce.number().int().positive().default(60000),
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(100),
  // observability (@nestjs/observe): enabled only when key and secret are set
  OBSERVE_APP_KEY: z.string().optional(),
  OBSERVE_APP_SECRET: z.string().optional(),
  OBSERVE_SERVICE_ID: z.string().min(1).default('dota-metrics'),
};

// settings of the API only: the tokens
const apiEnv = {
  // RSA key pair (RS256): only this service signs tokens with the private
  // key; other services validate them with the public key
  JWT_PRIVATE_KEY: base64Pem,
  JWT_PUBLIC_KEY: base64Pem,
  JWT_ISSUER: z.string().min(1).default('dota-metrics'),
  JWT_AUDIENCE: z.string().min(1).default('dota-metrics'),
  // access token lifetime in seconds
  JWT_EXPIRES_IN: z.coerce.number().int().positive().default(900),
  // refresh token lifetime in seconds
  JWT_REFRESH_EXPIRES_IN: z.coerce.number().int().positive().default(604800),
};

/**
 * Worker and collection job: they do not issue tokens, so only the API
 * requires the JWT keys
 */
export const workerEnvSchema = z.object(commonEnv);

/** API: every setting, with the JWT key pair checked */
export const envSchema = z
  .object({ ...commonEnv, ...apiEnv })
  .superRefine((env, ctx) => {
    const privateKey = keyOrNull(() => createPrivateKey(env.JWT_PRIVATE_KEY));
    const publicKey = keyOrNull(() => createPublicKey(env.JWT_PUBLIC_KEY));

    if (!privateKey || privateKey.asymmetricKeyType !== 'rsa') {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_PRIVATE_KEY'],
        message: 'must be a base64 encoded RSA private key (PEM)',
      });
    } else if ((privateKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_PRIVATE_KEY'],
        message: 'RSA key must have at least 2048 bits',
      });
    }

    if (!publicKey) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_PUBLIC_KEY'],
        message: 'must be a base64 encoded RSA public key (PEM)',
      });
    }

    if (privateKey && publicKey) {
      const derived = createPublicKey(privateKey).export({ format: 'jwk' });
      const given = publicKey.export({ format: 'jwk' });
      if (derived.n !== given.n || derived.e !== given.e) {
        ctx.addIssue({
          code: 'custom',
          path: ['JWT_PUBLIC_KEY'],
          message: 'does not match JWT_PRIVATE_KEY',
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

export const isProduction = (environment: string) =>
  environment === 'production';
