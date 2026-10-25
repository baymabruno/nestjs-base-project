import { defineConfig } from 'prisma/config';

// the Prisma CLI does not read .env by itself; existing variables (e.g. from
// docker-compose or CI) take precedence over the file
try {
  process.loadEnvFile();
} catch {
  // no .env file: the variables come from the environment
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // only migrate/introspection use it; "prisma generate" runs without it.
  // DIRECT_URL, when set, is a connection that supports migrations (e.g. the
  // session pooler of Supabase, while DATABASE_URL uses the transaction one)
  datasource: {
    url: process.env.DIRECT_URL || process.env.DATABASE_URL || '',
  },
});
