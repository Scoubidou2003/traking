export enum ErrorSeverity {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  FATAL = 'FATAL',
}

export enum ErrorCategory {
  NETWORK = 'NETWORK',
  AUTH = 'AUTH',
  VALIDATION = 'VALIDATION',
  NOT_FOUND = 'NOT_FOUND',
  SERVER = 'SERVER',
  RUNTIME = 'RUNTIME',
  UNKNOWN = 'UNKNOWN',
}

export interface AppError {
  message: string;
  status?: number;
  category: ErrorCategory;
  severity: ErrorSeverity;
  fieldErrors?: Record<string, string[]>;
  details?: unknown;
  stack?: string;
  digest?: string;
  originalError?: unknown;
}

export interface ErrorContext {
  route?: string;
  segment?: string;
  locale?: string;
  userId?: string;
  [key: string]: unknown;
}

export interface ErrorLogEntry {
  timestamp: string;
  error: AppError;
  context: ErrorContext;
  userAgent: string;
}

// Backwards compatibility alias
export type ClassifiedError = AppError;
