import { requiredEnv } from '../../test/support/env.js';
import { generateJwtKeys } from '../../test/support/jwt-keys.js';
import { envSchema, workerEnvSchema } from './env.validation.js';

const base = { ...requiredEnv(), JWT_EXPIRES_IN: '3600' };

describe('envSchema', () => {
  it('applies defaults and converts types', () => {
    const env = envSchema.parse(base);

    expect(env).toMatchObject({
      APP_ENVIRONMENT: 'develop',
      PORT: 3000,
      SWAGGER: false,
      LOG_LEVEL: 'log',
      CORS_ORIGINS: [],
      TRUST_PROXY: false,
      JWT_ISSUER: 'dota-metrics',
      JWT_AUDIENCE: 'dota-metrics',
      JWT_EXPIRES_IN: 3600,
      JWT_REFRESH_EXPIRES_IN: 604800,
    });
    expect(env.JWT_PRIVATE_KEY).toContain('-----BEGIN PRIVATE KEY-----');
  });

  it('starts the collection by the routes unless turned off', () => {
    expect(envSchema.parse(base).INGESTION_RUN_ENABLED).toBe(true);
    expect(
      envSchema.parse({ ...base, INGESTION_RUN_ENABLED: 'false' })
        .INGESTION_RUN_ENABLED,
    ).toBe(false);
    expect(() =>
      envSchema.parse({ ...base, INGESTION_RUN_ENABLED: 'no' }),
    ).toThrow();
  });

  it('parses the CORS origin list', () => {
    const env = envSchema.parse({
      ...base,
      CORS_ORIGINS: 'https://a.com, https://b.com,',
    });

    expect(env.CORS_ORIGINS).toEqual(['https://a.com', 'https://b.com']);
  });

  it('parses the list of websites whose cache the collection clears', () => {
    expect(envSchema.parse(base).SITE_URL).toEqual([]);
    expect(
      envSchema.parse({
        ...base,
        SITE_URL: 'https://dota.example.com, https://bf.example.com',
      }).SITE_URL,
    ).toEqual(['https://dota.example.com', 'https://bf.example.com']);
    expect(() => envSchema.parse({ ...base, SITE_URL: 'not a url' })).toThrow();
  });

  it('accepts the game of the container, or none for every game', () => {
    expect(envSchema.parse(base).GAME).toBeUndefined();
    expect(envSchema.parse({ ...base, GAME: '' }).GAME).toBeUndefined();
    expect(envSchema.parse({ ...base, GAME: 'battlefield-6' }).GAME).toBe(
      'battlefield-6',
    );
    expect(() => envSchema.parse({ ...base, GAME: 'quake' })).toThrow();
  });

  it.each([
    ['true', true],
    ['false', false],
    ['1', 1],
    ['loopback, 10.0.0.0/8', 'loopback, 10.0.0.0/8'],
  ])('parses TRUST_PROXY=%s', (value, expected) => {
    expect(envSchema.parse({ ...base, TRUST_PROXY: value }).TRUST_PROXY).toBe(
      expected,
    );
  });

  it('requires the JWT settings', () => {
    expect(envSchema.safeParse({}).success).toBe(false);
  });

  it('rejects a DATABASE_URL that is not PostgreSQL', () => {
    expect(
      envSchema.safeParse({ ...base, DATABASE_URL: 'mysql://localhost/db' })
        .success,
    ).toBe(false);
  });

  it('rejects an invalid log level', () => {
    expect(envSchema.safeParse({ ...base, LOG_LEVEL: 'trace' }).success).toBe(
      false,
    );
  });

  it('rejects an invalid private key', () => {
    const result = envSchema.safeParse({
      ...base,
      JWT_PRIVATE_KEY: Buffer.from('not a key').toString('base64'),
    });

    expect(result.success).toBe(false);
  });

  it('rejects a public key from another key pair', () => {
    const result = envSchema.safeParse({
      ...base,
      JWT_PUBLIC_KEY: generateJwtKeys().JWT_PUBLIC_KEY,
    });

    expect(result.success).toBe(false);
  });

  it('decodes the certificate of the database authority', () => {
    const pem = '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----\n';
    const env = envSchema.parse({
      ...base,
      DATABASE_CA_CERT: Buffer.from(pem).toString('base64'),
    });

    expect(env.DATABASE_CA_CERT).toBe(pem);
    expect(envSchema.parse(base).DATABASE_CA_CERT).toBeUndefined();
    expect(() =>
      envSchema.parse({
        ...base,
        DATABASE_CA_CERT: Buffer.from('not a certificate').toString('base64'),
      }),
    ).toThrow(/certificate/);
  });

  it('accepts an optional DIRECT_URL for the migrations', () => {
    expect(
      envSchema.parse({ ...base, DIRECT_URL: '' }).DIRECT_URL,
    ).toBeUndefined();
    expect(
      envSchema.parse({ ...base, DIRECT_URL: 'postgresql://u:p@host:5432/db' })
        .DIRECT_URL,
    ).toBe('postgresql://u:p@host:5432/db');
    expect(() =>
      envSchema.parse({ ...base, DIRECT_URL: 'mysql://u:p@host/db' }),
    ).toThrow(/postgresql/);
  });

  it('accepts an empty INGESTION_TOKEN and rejects a short one', () => {
    expect(
      envSchema.parse({ ...base, INGESTION_TOKEN: '' }).INGESTION_TOKEN,
    ).toBeUndefined();
    expect(() =>
      envSchema.parse({ ...base, INGESTION_TOKEN: 'short' }),
    ).toThrow(/32 characters/);
  });

  it('does not require the JWT keys in the worker', () => {
    const { JWT_PRIVATE_KEY, JWT_PUBLIC_KEY, ...worker } = base;

    expect(JWT_PRIVATE_KEY && JWT_PUBLIC_KEY).toBeTruthy();
    expect(workerEnvSchema.parse(worker)).toMatchObject({
      DATABASE_URL: base.DATABASE_URL,
      PUBLIC_WINDOW_HOURS: 24,
    });
    expect(() => envSchema.parse(worker)).toThrow();
  });
});
