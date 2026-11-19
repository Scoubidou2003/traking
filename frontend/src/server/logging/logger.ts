import * as winston from 'winston';
import Transport from 'winston-transport';
import { config } from '../config';
import type { LoggingConfig } from '../config/configuration';
import { getRequestId } from '../http/context';
import { redact, sanitizeUrl } from './redact';

/**
 * Application logger: same API and same redaction as the NestJS backend's
 * LoggerService (winston).
 *
 * Serverless (Vercel): the file system is read-only and ephemeral, so the
 * rotating log files of the backend become structured JSON on stdout, which
 * Vercel collects (and can drain to an external store). Warnings and errors
 * still go to the `logs` table when LOG_DB_ENABLED=true, as before.
 */
const redactFormat = winston.format(info => {
  const meta = (info as Record<string, unknown>).metadata;
  if (meta && typeof meta === 'object') {
    (info as Record<string, unknown>).metadata = redact(meta);
  }
  return info;
});

/** Writes warnings and errors to the `logs` table (backend: DatabaseTransport). */
class DatabaseTransport extends Transport {
  log(
    info: { level: string; message: string; context?: string; trace?: string; meta?: unknown },
    callback: () => void
  ): void {
    setImmediate(() => this.emit('logged', info));
    if (info.level === 'error' || info.level === 'warn') {
      // Imported lazily: the database client logs through this logger.
      void import('../db/prisma')
        .then(({ prisma }) =>
          prisma.log.create({
            data: {
              level: info.level,
              message: info.message,
              context: info.context || null,
              trace: info.trace || null,
              meta: info.meta ? JSON.stringify(info.meta) : null,
            },
          })
        )
        .catch(error => {
          // Fail silently to avoid logging loops (this is the logger itself).
          // eslint-disable-next-line no-console
          console.error('Failed to write log to database:', error);
        });
    }
    callback();
  }
}

function createWinston(): winston.Logger {
  // The logger must keep working when the configuration itself is invalid
  // (that error has to be logged): fall back to console-only defaults.
  let logging: LoggingConfig | undefined;
  let nodeEnv: string = process.env.NODE_ENV ?? 'development';
  try {
    logging = config.get<LoggingConfig>('logging');
    nodeEnv = config.get<string>('app.nodeEnv');
  } catch {
    logging = undefined;
  }
  const transports: winston.transport[] = [];

  if (nodeEnv !== 'test') {
    transports.push(
      new winston.transports.Console({
        format:
          nodeEnv === 'production'
            ? winston.format.combine(winston.format.timestamp(), winston.format.json())
            : winston.format.combine(
                winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
                winston.format.colorize({ all: true }),
                winston.format.printf(({ timestamp, level, message, context, ...meta }) => {
                  const contextStr = context ? `[${context}] ` : '';
                  const metaStr =
                    Object.keys(meta).length && meta.timestamp !== timestamp
                      ? ` ${JSON.stringify(meta)}`
                      : '';
                  return `${timestamp} ${level}: ${contextStr}${message}${metaStr}`;
                })
              ),
      })
    );
  }
  if (logging?.dbEnabled) transports.push(new DatabaseTransport({ level: 'warn' }));
  if (transports.length === 0) transports.push(new winston.transports.Console({ silent: true }));

  return winston.createLogger({
    level: logging?.level || 'info',
    format: winston.format.combine(
      winston.format.timestamp(),
      winston.format.errors({ stack: true }),
      winston.format.metadata({ fillExcept: ['message', 'level', 'timestamp', 'context'] }),
      redactFormat()
    ),
    transports,
  });
}

let instance: winston.Logger | null = null;
const winstonLogger = () => (instance ??= createWinston());

export class LoggerService {
  private meta(context?: string, extra?: Record<string, unknown>): Record<string, unknown> {
    const requestId = getRequestId();
    return { context, ...(requestId && { requestId }), ...extra };
  }

  log(message: string, context?: string): void {
    winstonLogger().info(message, this.meta(context));
  }

  error(message: string, trace?: string, context?: string): void {
    winstonLogger().error(message, this.meta(context, { trace }));
  }

  warn(message: string, context?: string): void {
    winstonLogger().warn(message, this.meta(context));
  }

  debug(message: string, context?: string): void {
    winstonLogger().debug(message, this.meta(context));
  }

  verbose(message: string, context?: string): void {
    winstonLogger().verbose(message, this.meta(context));
  }

  logWithMeta(
    level: string,
    message: string,
    meta: Record<string, unknown>,
    context?: string
  ): void {
    winstonLogger().log(level, message, this.meta(context, meta));
  }

  logPerformance(
    operation: string,
    durationMs: number,
    context?: string,
    additionalMeta?: Record<string, unknown>
  ): void {
    winstonLogger().info(
      `Performance: ${operation} completed in ${durationMs}ms`,
      this.meta(context || 'Performance', { durationMs, operation, ...additionalMeta })
    );
  }

  logHttpRequest(
    method: string,
    url: string,
    statusCode: number,
    durationMs: number,
    userId?: string
  ): void {
    // Drop the query string — it can carry tokens/OTPs (?token=, ?code=).
    const safeUrl = sanitizeUrl(url);
    winstonLogger().info(
      `${method} ${safeUrl} ${statusCode} - ${durationMs}ms`,
      this.meta('HTTP', { method, url: safeUrl, statusCode, durationMs, userId })
    );
  }

  logDatabaseQuery(query: string, durationMs: number, context?: string): void {
    winstonLogger().debug(
      `Database Query: ${query} - ${durationMs}ms`,
      this.meta(context || 'Database', { query, durationMs })
    );
  }
}

export const logger = new LoggerService();
