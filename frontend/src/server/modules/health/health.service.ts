import { Injectable } from '@/server/core/nest';
import { ConfigService } from '@/server/config';
import { HEALTH_DEFAULTS, type HealthCheckConfig } from '@/server/config/configuration';
import { LoggerService } from '@/server/logging/logger';
import { DatabaseHealthIndicator } from './indicators/database.health';
import { StorageHealthIndicator } from './indicators/storage.health';
import { SmtpHealthIndicator } from './indicators/smtp.health';
import type { HealthIndicatorResult } from './terminus';

/**
 * The backend's HealthController logic with @nestjs/terminus's
 * HealthCheckService + MemoryHealthIndicator semantics: indicators run in
 * parallel; any 'down' (or HealthCheckError) makes the whole check 'error',
 * answered 503 with the same `{ status, details }` body as the 200.
 */
export type HealthIndicatorFunction = () => Promise<HealthIndicatorResult>;

export interface HealthSummary {
  status: 'ok' | 'error';
  details: HealthIndicatorResult;
}

@Injectable()
export class HealthService {
  private readonly options: HealthCheckConfig;

  constructor(
    private readonly database: DatabaseHealthIndicator,
    private readonly storage: StorageHealthIndicator,
    private readonly smtp: SmtpHealthIndicator,
    private readonly logger: LoggerService,
    config: ConfigService
  ) {
    this.options = config.get<HealthCheckConfig>('healthCheck') ?? {
      enabled: true,
      ...HEALTH_DEFAULTS,
    };
  }

  /** Liveness: process memory only. */
  live(): Promise<{ httpStatus: number; summary: HealthSummary }> {
    return this.run(this.memoryChecks());
  }

  /** Readiness: PostgreSQL only. */
  ready(): Promise<{ httpStatus: number; summary: HealthSummary }> {
    return this.run([() => this.pingDatabase()]);
  }

  /** Every indicator (database, memory, storage, smtp). */
  check(): Promise<{ httpStatus: number; summary: HealthSummary }> {
    return this.run([
      () => this.pingDatabase(),
      ...this.memoryChecks(),
      () => this.storage.isHealthy('storage', this.options.storageTimeoutMs),
      () =>
        this.smtp.isHealthy('smtp', {
          timeoutMs: this.options.smtpTimeoutMs,
          cacheMs: this.options.smtpCacheMs,
        }),
    ]);
  }

  private pingDatabase() {
    return this.database.isHealthy('database', this.options.dbTimeoutMs);
  }

  private memoryChecks(): HealthIndicatorFunction[] {
    const memory = (key: string, kind: 'heap' | 'rss', threshold: number) => async () => {
      const usage = process.memoryUsage();
      const used = kind === 'heap' ? usage.heapUsed : usage.rss;
      return {
        [key]:
          threshold < used
            ? { message: `Used ${kind} exceeded the set threshold`, status: 'down' as const }
            : { status: 'up' as const },
      } as HealthIndicatorResult;
    };
    return [
      memory('memory_heap', 'heap', this.options.heapBytes),
      memory('memory_rss', 'rss', this.options.rssBytes),
    ];
  }

  private async run(
    checks: HealthIndicatorFunction[]
  ): Promise<{ httpStatus: number; summary: HealthSummary }> {
    const results: HealthIndicatorResult[] = [];
    const errors: HealthIndicatorResult[] = [];
    const settled = await Promise.allSettled(checks.map(h => h()));
    for (const res of settled) {
      if (res.status === 'fulfilled') {
        for (const [key, value] of Object.entries(res.value)) {
          if (value.status === 'up') results.push({ [key]: value });
          else if (value.status === 'down') errors.push({ [key]: value });
        }
      } else {
        const error = res.reason as {
          isHealthCheckError?: boolean;
          causes?: HealthIndicatorResult;
        };
        // Not Terminus's down signal: a real bug, answered 500 by the error filter.
        if (!error?.isHealthCheckError) throw res.reason;
        errors.push(error.causes ?? {});
      }
    }
    const details = Object.assign({}, ...results, ...errors) as HealthIndicatorResult;
    if (errors.length > 0) {
      this.logger.error(
        `Health Check has failed! ${JSON.stringify(details)}`,
        undefined,
        'HealthCheckService'
      );
      return { httpStatus: 503, summary: { status: 'error', details } };
    }
    return { httpStatus: 200, summary: { status: 'ok', details } };
  }
}
