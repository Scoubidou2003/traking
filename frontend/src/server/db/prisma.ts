import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { container } from '../core/di';
import { logger } from '../logging/logger';

/**
 * The database client (backend: PrismaService). One per server instance:
 * resolved through the container (services inject `PrismaService`), so a warm
 * serverless instance reuses its connections and Next's dev hot reload does
 * not open a new pool on every change.
 *
 * On Vercel, DATABASE_URL must point at a pooled endpoint (PgBouncer /
 * provider pooler): many short-lived instances share the database. PG_POOL_MAX
 * caps the connections one instance may hold (default 5 on Vercel, 10 elsewhere).
 */
export class PrismaService extends PrismaClient {
  constructor() {
    const max = Number(process.env.PG_POOL_MAX) || (process.env.VERCEL ? 5 : 10);
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, max });
    super({
      adapter: new PrismaPg(pool),
      log: [
        { level: 'query', emit: 'event' },
        { level: 'error', emit: 'event' },
        { level: 'warn', emit: 'event' },
      ],
    });

    if (process.env.NODE_ENV === 'development') {
      this.$on('query' as never, (e: { query: string; duration: number }) =>
        logger.logDatabaseQuery(e.query, e.duration, 'Prisma')
      );
    }
    this.$on('error' as never, (e: { message: string; target: string }) =>
      logger.error(`Prisma Error: ${e.message}`, e.target, 'Prisma')
    );
    this.$on('warn' as never, (e: { message: string }) =>
      logger.warn(`Prisma Warning: ${e.message}`, 'Prisma')
    );
  }
}

const globalForPrisma = globalThis as unknown as { __hexatracePrisma?: PrismaService };
container.provide(PrismaService, () => (globalForPrisma.__hexatracePrisma ??= new PrismaService()));

/** The shared client, for code outside the services (logging, jobs, tests). */
export const prisma: PrismaService = container.get(PrismaService);
