import { isDevelopment, isProduction } from '@/lib/env';
import { AppError, ErrorContext, ErrorLogEntry, ErrorSeverity } from './errorTypes';

const ERROR_STORAGE_KEY = 'app_error_logs';
const MAX_STORED_ERRORS = 50;
const MAX_LOGS_PER_MINUTE = 10;

export class ErrorLogger {
  private static logCount = 0;
  private static lastLogTime = Date.now();

  static log(error: AppError, context: ErrorContext = {}): void {
    if (!this.shouldLog()) {
      console.warn('Error logging rate limit exceeded');
      return;
    }

    const logEntry = this.createLogEntry(error, context);

    this.logToConsole(logEntry);
    this.storeInLocalStorage(logEntry);

    if (isProduction) {
      this.sendToMonitoring(logEntry);
    }
  }

  private static createLogEntry(error: AppError, context: ErrorContext): ErrorLogEntry {
    return {
      timestamp: new Date().toISOString(),
      error,
      context: {
        ...context,
        userAgent: this.getUserAgent(),
      },
      userAgent: this.getUserAgent(),
    };
  }

  private static logToConsole(logEntry: ErrorLogEntry): void {
    const { error, context } = logEntry;
    const message = `[${error.severity}] ${error.category}: ${error.message}`;

    switch (error.severity) {
      case ErrorSeverity.FATAL:
      case ErrorSeverity.HIGH:
        // eslint-disable-next-line no-console
        console.error(message, { error, context, stack: isDevelopment ? error.stack : undefined });
        break;
      case ErrorSeverity.MEDIUM:
        console.warn(message, { error, context, stack: isDevelopment ? error.stack : undefined });
        break;
      case ErrorSeverity.LOW:
        // eslint-disable-next-line no-console
        console.info(message, { error, context });
        break;
      default:
        // eslint-disable-next-line no-console
        console.log(message, { error, context });
    }
  }

  private static storeInLocalStorage(logEntry: ErrorLogEntry): void {
    if (typeof window === 'undefined') return;
    try {
      const stored = localStorage.getItem(ERROR_STORAGE_KEY);
      const errors: ErrorLogEntry[] = stored ? JSON.parse(stored) : [];
      errors.unshift(logEntry);
      localStorage.setItem(ERROR_STORAGE_KEY, JSON.stringify(errors.slice(0, MAX_STORED_ERRORS)));
    } catch {
      console.warn('Failed to store error in localStorage');
    }
  }

  private static sendToMonitoring(logEntry: ErrorLogEntry): void {
    // TODO: integrate with Sentry or a similar service
    // Example:
    // Sentry.captureException(logEntry.error.originalError, {
    //   level: mapSeverityToSentryLevel(logEntry.error.severity),
    //   tags: { category: logEntry.error.category },
    //   extra: logEntry.context,
    // });
    // eslint-disable-next-line no-console
    console.debug('[ErrorLogger] Would send to monitoring:', logEntry);
  }

  private static shouldLog(): boolean {
    const now = Date.now();
    if (now - this.lastLogTime > 60_000) {
      this.logCount = 0;
      this.lastLogTime = now;
    }
    return ++this.logCount <= MAX_LOGS_PER_MINUTE;
  }

  static getStoredErrors(): ErrorLogEntry[] {
    if (typeof window === 'undefined') return [];
    try {
      const stored = localStorage.getItem(ERROR_STORAGE_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  }

  static clearStoredErrors(): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.removeItem(ERROR_STORAGE_KEY);
    } catch {
      console.warn('Failed to clear stored errors');
    }
  }

  private static getUserAgent(): string {
    if (typeof window === 'undefined') return 'server';
    return window.navigator.userAgent;
  }
}
