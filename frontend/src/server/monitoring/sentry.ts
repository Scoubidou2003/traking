import * as Sentry from '@sentry/node';
import { config } from '../config';
import type { SentryConfig } from '../config/configuration';
import { onServerError } from '../http/errors';
import { logger } from '../logging/logger';

/**
 * Sentry, as the backend configured it (sentry.config.ts): same conditions
 * (SENTRY_ENABLED + DSN, development/staging only), same integrations, same
 * scrubbing of authorization/cookie headers, 5xx exceptions and the request
 * duration metric. Started once per server instance (src/instrumentation.ts).
 */
let initialized = false;

export async function initializeSentry(): Promise<void> {
  if (initialized) return;
  initialized = true;
  const sentryConfig = config.get<SentryConfig>('sentry');
  const appEnv = config.get<string>('app.appEnv');
  if (!sentryConfig?.enabled) {
    logger.log('Sentry is disabled', 'Sentry');
    return;
  }
  if (!sentryConfig.dsn) {
    logger.warn('Sentry DSN is not configured. Skipping Sentry initialization.', 'Sentry');
    return;
  }
  if (appEnv !== 'development' && appEnv !== 'staging') {
    logger.log(`Sentry is not enabled for ${appEnv} environment`, 'Sentry');
    return;
  }
  logger.log(`Initializing Sentry for ${appEnv} environment...`, 'Sentry');
  // Native module: loaded only when Sentry is on.
  const { nodeProfilingIntegration } = await import('@sentry/profiling-node');
  Sentry.init({
    dsn: sentryConfig.dsn,
    environment: sentryConfig.environment,
    release: sentryConfig.release,
    debug: sentryConfig.debug,
    tracesSampleRate: sentryConfig.tracesSampleRate,
    profilesSampleRate: sentryConfig.profilesSampleRate,
    integrations: [
      nodeProfilingIntegration(),
      Sentry.httpIntegration(),
      Sentry.nativeNodeFetchIntegration(),
    ],
    beforeSend(event) {
      if (sentryConfig.debug) logger.log(`Sentry event: ${event.event_id ?? 'unknown'}`, 'Sentry');
      if (process.env.NODE_ENV === 'test') return null;
      return event;
    },
    beforeBreadcrumb(breadcrumb) {
      if (breadcrumb.category === 'http' && breadcrumb.data?.headers) {
        delete breadcrumb.data.headers.authorization;
        delete breadcrumb.data.headers.cookie;
      }
      return breadcrumb;
    },
  });
  onServerError(exception => captureSentryException(exception, 'ExceptionFilter'));
  logger.log('Sentry initialized successfully', 'Sentry');
}

export function captureSentryException(exception: unknown, context?: string): void {
  Sentry.withScope(scope => {
    if (context) scope.setTag('context', context);
    if (exception instanceof Error) Sentry.captureException(exception);
    else Sentry.captureMessage(String(exception), 'error');
  });
}

export function captureSentryMetric(
  name: string,
  value: number,
  unit: string = 'millisecond',
  tags?: Record<string, string>
): void {
  Sentry.metrics.gauge(name, value, { unit, attributes: tags });
}
