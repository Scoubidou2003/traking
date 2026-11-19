import { Controller, Get, HttpStatus, Res, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import {
  ApiExtraModels,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Response } from 'express';
import {
  HealthCheck,
  HealthCheckResult,
  HealthCheckService,
  HealthIndicatorFunction,
  MemoryHealthIndicator,
} from '@nestjs/terminus';
import { Public } from '../../common/decorators/public.decorator';
import { HealthCheckConfig, HEALTH_DEFAULTS } from '../../config/configuration';
import { DatabaseHealthIndicator } from './indicators/database.health';
import { StorageHealthIndicator } from './indicators/storage.health';
import { SmtpHealthIndicator } from './indicators/smtp.health';
import { HealthIndicatorDto, HealthSummaryDto } from './dto/health.dto';

/** Terminus's `info` and `error` are just `details` partitioned on a field each entry carries. */
export interface HealthSummary {
  status: HealthCheckResult['status'];
  details: HealthCheckResult['details'];
}

function toSummary(result: HealthCheckResult): HealthSummary {
  return { status: result.status, details: result.details };
}

/**
 * Liveness and readiness answer two different questions and must not be
 * conflated — see ./README.md.
 *
 * `@Public()` clears the global JwtAuthGuard and `@SkipThrottle()` the global
 * ThrottlerGuard: a probe that gets a 401 or a 429 reads as an outage.
 */
@ApiTags('Health')
@ApiExtraModels(HealthIndicatorDto)
@Controller('health')
@Public()
@SkipThrottle()
export class HealthController {
  private readonly options: HealthCheckConfig;

  constructor(
    private readonly health: HealthCheckService,
    private readonly database: DatabaseHealthIndicator,
    private readonly storage: StorageHealthIndicator,
    private readonly smtp: SmtpHealthIndicator,
    private readonly memory: MemoryHealthIndicator,
    config: ConfigService,
  ) {
    // Resolved once at construction: a per-request config.get() on the route
    // an orchestrator hits every few seconds buys nothing.
    this.options = config.get<HealthCheckConfig>('healthCheck') ?? {
      enabled: true,
      ...HEALTH_DEFAULTS,
    };
  }

  /**
   * Liveness — process only. Deliberately touches no external service: the
   * response to a failed liveness probe is a restart, and a restart cannot fix
   * an unreachable database; it only takes down every replica in lockstep while
   * the database is already struggling.
   */
  @Get('live')
  @HealthCheck({ noCache: true, swaggerDocumentation: false })
  @ApiOperation({
    summary: 'Liveness probe',
    description: 'Process health only (heap, RSS). Never touches a dependency.',
  })
  @ApiOkResponse({ description: 'The process is alive.', type: HealthSummaryDto })
  @ApiServiceUnavailableResponse({
    description: 'Over the memory ceiling. Same body shape as the 200.',
    type: HealthSummaryDto,
  })
  live(@Res({ passthrough: true }) res: Response): Promise<HealthSummary> {
    return this.run(res, this.memoryChecks());
  }

  /**
   * Readiness — critical dependencies only. A 503 here pulls the instance out
   * of the load balancer, so nothing optional belongs in this list.
   */
  @Get('ready')
  @HealthCheck({ noCache: true, swaggerDocumentation: false })
  @ApiOperation({
    summary: 'Readiness probe',
    description: 'Critical dependencies only (PostgreSQL). This is the route to page on.',
  })
  @ApiOkResponse({ description: 'The instance can serve traffic.', type: HealthSummaryDto })
  @ApiServiceUnavailableResponse({
    description: 'A critical dependency is unavailable. Same body shape as the 200.',
    type: HealthSummaryDto,
  })
  ready(@Res({ passthrough: true }) res: Response): Promise<HealthSummary> {
    return this.run(res, [() => this.pingDatabase()]);
  }

  /**
   * Full picture — critical + optional. For humans, dashboards and uptime
   * monitors. Do NOT page on this route: a degraded mail provider turns it red
   * while the API is serving traffic perfectly.
   */
  @Get()
  @HealthCheck({ noCache: true, swaggerDocumentation: false })
  @ApiOperation({
    summary: 'Full health check',
    description:
      'Every indicator, critical and optional (database, memory, storage, smtp). ' +
      'For diagnosis — page on /health/ready instead.',
  })
  @ApiOkResponse({ description: 'Every indicator is up.', type: HealthSummaryDto })
  @ApiServiceUnavailableResponse({
    description:
      'At least one indicator is down — see `details`. Same body shape as the 200, ' +
      'so a probe can parse one contract regardless of status.',
    type: HealthSummaryDto,
  })
  check(@Res({ passthrough: true }) res: Response): Promise<HealthSummary> {
    return this.run(res, [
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

  // Shared by ready() and check() so the two route definitions cannot drift apart.
  private pingDatabase(): ReturnType<DatabaseHealthIndicator['isHealthy']> {
    return this.database.isHealthy('database', this.options.dbTimeoutMs);
  }

  // Shared by live() and check(), same reason.
  private memoryChecks(): HealthIndicatorFunction[] {
    return [
      () => this.memory.checkHeap('memory_heap', this.options.heapBytes),
      () => this.memory.checkRSS('memory_rss', this.options.rssBytes),
    ];
  }

  /**
   * One response shape for both outcomes.
   *
   * HealthCheckService.check() signals failure by throwing
   * ServiceUnavailableException. Left to propagate, the global
   * AllExceptionsFilter rewrites the body and the 503 comes back shaped
   * differently from the 200, with the health data destroyed. Setting the
   * status and returning normally keeps the filter out of it.
   */
  private async run(res: Response, checks: HealthIndicatorFunction[]): Promise<HealthSummary> {
    try {
      return toSummary(await this.health.check(checks));
    } catch (error) {
      // Anything that is not Terminus's down signal is a real bug: let the
      // global filter log it and answer 500.
      if (!(error instanceof ServiceUnavailableException)) throw error;

      res.status(HttpStatus.SERVICE_UNAVAILABLE);
      return toSummary(error.getResponse() as HealthCheckResult);
    }
  }
}
