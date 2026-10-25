import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { Env } from '../config/env.validation.js';
import { PrismaClient } from '../generated/prisma/client.js';

// waiting for a connection of the pool, and the longest transaction
const TRANSACTION_MAX_WAIT_MS = 10_000;
const TRANSACTION_TIMEOUT_MS = 120_000;

/**
 * Database client. The connection opens on the first query, so the app starts
 * even while the database is unavailable (reported by /health). With
 * DATABASE_CA_CERT, it uses TLS and checks the server certificate.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(config: ConfigService<Env, true>) {
    const ca = config.get('DATABASE_CA_CERT', { infer: true });
    super({
      adapter: new PrismaPg({
        connectionString: config.get('DATABASE_URL', { infer: true }),
        // TLS checking the server with the given authority (e.g. Supabase)
        ...(ca && { ssl: { ca, rejectUnauthorized: true } }),
      }),
      // the syncs replace whole tables (tens of thousands of rows) and the
      // statistics are rebuilt in one transaction: with a remote database
      // (e.g. Supabase), they take longer than the default 5 seconds
      transactionOptions: {
        maxWait: TRANSACTION_MAX_WAIT_MS,
        timeout: TRANSACTION_TIMEOUT_MS,
      },
    });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
