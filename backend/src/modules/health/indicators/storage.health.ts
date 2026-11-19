import { Inject, Injectable } from '@nestjs/common';
import { HealthCheckError, HealthIndicator, HealthIndicatorResult } from '@nestjs/terminus';
import { LoggerService } from '../../../common/logging/logger.service';
import { STORAGE_PROVIDER, StorageProvider } from '../../storage/storage.types';
import { withTimeout } from './with-timeout.util';
import { describeError, sanitiseError } from './sanitise-error.util';

/**
 * Object storage reachability, through the StorageProvider seam the app already
 * owns — the indicator borrows the S3 client, it never builds a second one.
 *
 * `ping()` is a HeadBucket, which checks reachability *and* credentials where a
 * plain TCP dial would not.
 *
 * **Optional, never in readiness**: storage being down degrades uploads and log
 * archival, it does not make this instance unable to serve a request.
 */
@Injectable()
export class StorageHealthIndicator extends HealthIndicator {
  constructor(
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    private readonly logger: LoggerService,
  ) {
    super();
  }

  async isHealthy(key: string, timeoutMs: number): Promise<HealthIndicatorResult> {
    const startedAt = Date.now();

    try {
      await withTimeout(this.storage.ping(), timeoutMs, 'storage ping');
      return this.getStatus(key, true, { responseTime: Date.now() - startedAt });
    } catch (error) {
      this.logger.warn(
        `Storage health check failed: ${describeError(error)}`,
        'StorageHealthIndicator',
      );
      throw new HealthCheckError(
        'Storage check failed',
        this.getStatus(key, false, {
          message: sanitiseError(error, 'storage unreachable'),
          responseTime: Date.now() - startedAt,
        }),
      );
    }
  }
}
