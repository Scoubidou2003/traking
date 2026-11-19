import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { logger } from '../logging/logger';

/**
 * The database client (backend: PrismaService). One per server instance:
 * kept on globalThis so Next's dev hot reload does not open a new pool on
 * every change, and so a warm serverless instance reuses its connections.
 *
 * On Vercel, DATABASE_URL must point at a pooled endpoint (PgBouncer /
 * provider pooler): many short-lived instances share the database. PG_POOL_MAX
 * caps the connections one instance may hold (default 5 on Vercel, 10 elsewhere).
 */
function createClient(): PrismaClient {
  const max = Number(process.env.PG_POOL_MAX) || (process.env.VERCEL ? 5 : 10);
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max });
  const client = new PrismaClient({
    adapter: new PrismaPg(pool),
    log: [
      { level: 'query', emit: 'event' },
      { level: 'error', emit: 'event' },
      { level: 'warn', emit: 'event' },
    ],
  });

  if (process.env.NODE_ENV === 'development') {
    client.$on('query', (e: { query: string; duration: number }) =>
      logger.logDatabaseQuery(e.query, e.duration, 'Prisma')
    );
  }
  client.$on('error', (e: { message: string; target: string }) =>
    logger.error(`Prisma Error: ${e.message}`, e.target, 'Prisma')
  );
  client.$on('warn', (e: { message: string }) =>
    logger.warn(`Prisma Warning: ${e.message}`, 'Prisma')
  );
  return client;
}

const globalForPrisma = globalThis as unknown as { __hexatracePrisma?: PrismaClient };

export const prisma: PrismaClient = (globalForPrisma.__hexatracePrisma ??= createClient());

/** Same name and shape as the backend's injectable, for ported services. */
export type PrismaService = PrismaClient;
