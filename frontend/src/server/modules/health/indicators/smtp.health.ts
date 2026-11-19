import { Injectable } from '@/server/core/nest';
import {
  HealthCheckError,
  HealthIndicator,
  HealthIndicatorResult,
} from '@/server/modules/health/terminus';
import { EmailService } from '@/server/modules/email/email.service';
import { LoggerService } from '@/server/logging/logger';
import { withTimeout } from '@/server/modules/health/indicators/with-timeout.util';
import {
  describeError,
  sanitiseError,
} from '@/server/modules/health/indicators/sanitise-error.util';

/** The verdict of one SMTP probe, independent of the Terminus result shape. */
interface SmtpOutcome {
  healthy: boolean;
  message?: string;
  responseTime: number;
}

export interface SmtpProbeOptions {
  timeoutMs: number;
  cacheMs: number;
}

/**
 * Mail transport reachability.
 *
 * `transporter.verify()` opens a real SMTP connection **and authenticates** —
 * which is what makes it a useful check and exactly why it must not run on
 * every hit: providers rate-limit or block a host that reconnects every few
 * seconds, and one dashboard on a 5s refresh is enough to trigger it. The
 * verdict is cached, and concurrent probes share a single dial.
 *
 * **Optional, never in readiness**: pulling healthy instances out of the load
 * balancer over a degraded mail provider is a self-inflicted outage.
 */
@Injectable()
export class SmtpHealthIndicator extends HealthIndicator {
  private cached?: { value: SmtpOutcome; expiresAt: number };
  private inFlight?: Promise<SmtpOutcome>;

  constructor(
    private readonly email: EmailService,
    private readonly logger: LoggerService
  ) {
    super();
  }

  async isHealthy(key: string, options: SmtpProbeOptions): Promise<HealthIndicatorResult> {
    const outcome = await this.resolveOutcome(options);

    if (outcome.healthy) {
      return this.getStatus(key, true, { responseTime: outcome.responseTime });
    }

    throw new HealthCheckError(
      'SMTP check failed',
      this.getStatus(key, false, {
        message: outcome.message,
        responseTime: outcome.responseTime,
      })
    );
  }

  private async resolveOutcome(options: SmtpProbeOptions): Promise<SmtpOutcome> {
    if (this.cached && this.cached.expiresAt > Date.now()) {
      return this.cached.value;
    }

    this.inFlight ??= this.probe(options.timeoutMs).finally(() => {
      this.inFlight = undefined;
    });

    const value = await this.inFlight;
    this.cached = { value, expiresAt: Date.now() + options.cacheMs };
    return value;
  }

  private async probe(timeoutMs: number): Promise<SmtpOutcome> {
    const startedAt = Date.now();

    try {
      await withTimeout(this.email.verifyConnection(), timeoutMs, 'smtp verify');
      return { healthy: true, responseTime: Date.now() - startedAt };
    } catch (error) {
      this.logger.warn(`SMTP health check failed: ${describeError(error)}`, 'SmtpHealthIndicator');
      return {
        healthy: false,
        message: sanitiseError(error, 'smtp verification failed'),
        responseTime: Date.now() - startedAt,
      };
    }
  }
}
