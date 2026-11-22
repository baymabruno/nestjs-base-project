import { inject } from 'vitest';
import { generateJwtKeys } from './support/jwt-keys.js';

const keys = generateJwtKeys();
// fixed values, so the tests do not depend on the developer's .env
// demo users enabled (they are off in production)
process.env.APP_ENVIRONMENT = 'test';
process.env.JWT_ISSUER = 'e2e-issuer';
process.env.JWT_AUDIENCE = 'e2e-audience';
process.env.JWT_PRIVATE_KEY ??= keys.JWT_PRIVATE_KEY;
process.env.JWT_PUBLIC_KEY ??= keys.JWT_PUBLIC_KEY;
// the e2e tests simulate a reverse proxy with X-Forwarded-For
process.env.TRUST_PROXY ??= '1';
// the collection route (GET /api/v1/<game>/ingestion/run) is enabled
process.env.INGESTION_TOKEN = 'e2e-ingestion-token-0123456789abcdef';
// no website: the tests never call the cache clearing of a real one
process.env.SITE_URL = '';
// every game in the same app, even run inside a container of one game (GAME)
process.env.GAME = '';
// the test databases are local, without TLS (the .env may point to a remote
// database with its certificate)
process.env.DATABASE_CA_CERT = '';
// documentation routes (/doc, /doc-json) are tested too
process.env.SWAGGER ??= 'true';
// database created by test/setup-db.ts for this test project
process.env.DATABASE_URL = inject('databaseUrl');
