import { Injectable, LoggerService as NestLoggerService } from '@nestjs/common';
import { Logger } from 'winston';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Inject } from '@nestjs/common';
import { sanitizeUrl } from './redact.util';
import { getRequestId } from '../context/request-context.als';

@Injectable()
export class LoggerService implements NestLoggerService {
  constructor(@Inject(WINSTON_MODULE_PROVIDER) private readonly logger: Logger) {}

  /**
   * Build the base meta for every log line: the context plus the current
   * request's correlation id (when inside a request scope) so logs can be tied
   * back to a single request/trace.
   */
  private meta(context?: string, extra?: Record<string, unknown>): Record<string, unknown> {
    const requestId = getRequestId();
    return { context, ...(requestId && { requestId }), ...extra };
  }

  /**
   * Write a log message
   */
  log(message: string, context?: string): void {
    this.logger.info(message, this.meta(context));
  }

  /**
   * Write an error message
   */
  error(message: string, trace?: string, context?: string): void {
    this.logger.error(message, this.meta(context, { trace }));
  }

  /**
   * Write a warning message
   */
  warn(message: string, context?: string): void {
    this.logger.warn(message, this.meta(context));
  }

  /**
   * Write a debug message
   */
  debug(message: string, context?: string): void {
    this.logger.debug(message, this.meta(context));
  }

  /**
   * Write a verbose message
   */
  verbose(message: string, context?: string): void {
    this.logger.verbose(message, this.meta(context));
  }

  /**
   * Write a log with additional metadata
   */
  logWithMeta(
    level: string,
    message: string,
    meta: Record<string, unknown>,
    context?: string,
  ): void {
    this.logger.log(level, message, this.meta(context, meta));
  }

  /**
   * Log performance metrics
   */
  logPerformance(
    operation: string,
    durationMs: number,
    context?: string,
    additionalMeta?: Record<string, unknown>,
  ): void {
    this.logger.info(
      `Performance: ${operation} completed in ${durationMs}ms`,
      this.meta(context || 'Performance', { durationMs, operation, ...additionalMeta }),
    );
  }

  /**
   * Log HTTP request
   */
  logHttpRequest(
    method: string,
    url: string,
    statusCode: number,
    durationMs: number,
    userId?: string,
  ): void {
    // Drop the query string — it can carry tokens/OTPs (?token=, ?code=).
    const safeUrl = sanitizeUrl(url);
    this.logger.info(
      `${method} ${safeUrl} ${statusCode} - ${durationMs}ms`,
      this.meta('HTTP', { method, url: safeUrl, statusCode, durationMs, userId }),
    );
  }

  /**
   * Log database query
   */
  logDatabaseQuery(query: string, durationMs: number, context?: string): void {
    this.logger.debug(
      `Database Query: ${query} - ${durationMs}ms`,
      this.meta(context || 'Database', { query, durationMs }),
    );
  }
}
