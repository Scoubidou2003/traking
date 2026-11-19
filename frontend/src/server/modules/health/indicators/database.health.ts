import { Injectable } from '@/server/core/nest';
import {
  HealthCheckError,
  HealthIndicator,
  HealthIndicatorResult,
} from '@/server/modules/health/terminus';
import { PrismaService } from '@/server/db/prisma';
import { LoggerService } from '@/server/logging/logger';
import { withTimeout } from '@/server/modules/health/indicators/with-timeout.util';
import {
  describeError,
  sanitiseError,
} from '@/server/modules/health/indicators/sanitise-error.util';

/**
 * PostgreSQL reachability, via a plain `SELECT 1`.
 *
 * Terminus ships `PrismaHealthIndicator.pingCheck`, and it is the wrong call on
 * a PostgreSQL project: it runs `$runCommandRaw` **first** and only falls back
 * to SQL when the thrown message contains the literal `'Use the mongodb
 * provider'`. Every probe therefore pays for a guaranteed exception, and
 * readiness starts reporting down the day Prisma rewords that string. Do not
 * "fix" this back to the built-in.
 */
@Injectable()
export class DatabaseHealthIndicator extends HealthIndicator {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: LoggerService
  ) {
    super();
  }

  async isHealthy(key: string, timeoutMs: number): Promise<HealthIndicatorResult> {
    const startedAt = Date.now();

    try {
      await withTimeout(this.prisma.$queryRaw`SELECT 1`, timeoutMs, 'database ping');
      // responseTime on the up path too: a database answering SELECT 1 in
      // 900ms is the signal you want before it becomes a timeout.
      return this.getStatus(key, true, { responseTime: Date.now() - startedAt });
    } catch (error) {
      this.logger.error(
        `Database health check failed: ${describeError(error)}`,
        error instanceof Error ? error.stack : undefined,
        'DatabaseHealthIndicator'
      );
      throw new HealthCheckError(
        'Database check failed',
        this.getStatus(key, false, {
          message: sanitiseError(error, 'database ping failed'),
          responseTime: Date.now() - startedAt,
        })
      );
    }
  }
}
