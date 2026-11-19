import { Prisma } from '@prisma/client';
import { t } from '../i18n/translate';
import { logger } from '../logging/logger';
import { redact, sanitizeUrl } from '../logging/redact';
import { HttpException, HttpStatus } from './exceptions';

/**
 * Error responses: a port of the backend's global AllExceptionsFilter. Same
 * JSON body, same status mapping (Prisma included), same logging with the
 * same redaction, and never an internal message on a 500.
 */
export interface ErrorContext {
  /** Path and query, as Express's req.url (e.g. /api/v1/shipments?page=2). */
  url: string;
  method: string;
  requestId?: string;
  headers: Headers;
  body?: unknown;
  query: Record<string, string | string[]>;
  params: Record<string, string | string[]>;
  userId?: string;
}

export interface ErrorResult {
  status: number;
  body: Record<string, unknown>;
  headers: Record<string, string>;
}

type ServerErrorHook = (exception: unknown) => void;
let reportServerError: ServerErrorHook = () => {};
/** Lets the monitoring integration (Sentry) receive 5xx exceptions. */
export function onServerError(hook: ServerErrorHook): void {
  reportServerError = hook;
}

export function toErrorResult(exception: unknown, ctx: ErrorContext): ErrorResult {
  let status: number;
  let message: string | string[];
  let errorCode: string;
  let field: string | undefined;
  let errors: Record<string, string[]> | undefined;
  const headers: Record<string, string> = {};

  if (exception instanceof HttpException) {
    status = exception.getStatus();
    const exceptionResponse = exception.getResponse();

    if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
      const responseObj = exceptionResponse as Record<string, unknown>;

      if (responseObj.errors && typeof responseObj.errors === 'object') {
        message = (responseObj.message as string) || 'Validation failed';
        errorCode = (responseObj.errorCode as string) || 'ValidationError';
        errors = responseObj.errors as Record<string, string[]>;
      } else if (Array.isArray(responseObj.message)) {
        message = 'Validation failed';
        errorCode = 'ValidationError';
        errors = formatArrayMessagesToErrors(responseObj.message as string[]);
      } else {
        message = (responseObj.message as string) || exception.message;
        errorCode =
          (responseObj.errorCode as string) || (responseObj.error as string) || exception.name;
      }
      // e.g. AccountLockedException: tell the client how long to wait.
      if (typeof responseObj.retryAfterSeconds === 'number') {
        headers['Retry-After'] = String(responseObj.retryAfterSeconds);
      }
    } else {
      message = exceptionResponse as string;
      errorCode = exception.name;
    }
  } else if (
    exception instanceof Prisma.PrismaClientKnownRequestError &&
    exception.code === 'P2002'
  ) {
    const prismaError = handlePrismaUniqueConstraintError(exception);
    status = prismaError.status;
    message = prismaError.message;
    errorCode = prismaError.errorCode;
    field = prismaError.field;
  } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
    const prismaError = handlePrismaError(exception);
    status = prismaError.status;
    message = prismaError.message;
    errorCode = prismaError.errorCode;
  } else if (exception instanceof Error) {
    status = HttpStatus.INTERNAL_SERVER_ERROR;
    // Never surface the raw internal message to the client — it can leak
    // paths, query fragments, or config. The real message + stack are logged.
    message = t('common.errors.internalServerError', 'Internal server error');
    errorCode = 'InternalServerError';
  } else {
    status = HttpStatus.INTERNAL_SERVER_ERROR;
    message = 'Internal server error';
    errorCode = 'InternalServerError';
  }

  const body: Record<string, unknown> = {
    statusCode: status,
    timestamp: new Date().toISOString(),
    path: ctx.url,
    method: ctx.method,
    message,
    errorCode,
    requestId: ctx.requestId,
    ...(field && { field }),
    ...(errors && { errors }),
    ...(process.env.NODE_ENV === 'development' &&
      exception instanceof Error && { stack: exception.stack }),
  };

  logger.error(
    `${ctx.method} ${ctx.url} - ${status} - ${message}`,
    exception instanceof Error ? exception.stack : undefined,
    'ExceptionFilter'
  );
  logger.logWithMeta(
    'error',
    'Exception details',
    {
      exception: exception instanceof Error ? exception.message : exception,
      request: {
        url: sanitizeUrl(ctx.url),
        method: ctx.method,
        headers: sanitizeHeaders(ctx.headers),
        body: redact(ctx.body),
        query: redact(ctx.query),
        params: ctx.params,
        requestId: ctx.requestId,
        userId: ctx.userId,
      },
    },
    'ExceptionFilter'
  );

  if (status >= 500) reportServerError(exception);

  return { status, body, headers };
}

function sanitizeHeaders(headers: Headers): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  headers.forEach((value, key) => {
    if (key !== 'authorization' && key !== 'cookie') out[key] = value;
  });
  return out;
}

function handlePrismaUniqueConstraintError(exception: Prisma.PrismaClientKnownRequestError): {
  status: number;
  message: string;
  errorCode: string;
  field?: string;
} {
  const meta = exception.meta as { target?: string[] };
  const fields = meta?.target || [];
  const fieldMessages: Record<string, string> = {
    email: 'This email is already in use',
    username: 'This username is already taken',
    name: 'This name is already in use',
  };

  if (fields.length > 1) {
    return {
      status: HttpStatus.CONFLICT,
      message: `A record with these values already exists: ${fields.join(', ')}`,
      errorCode: 'DUPLICATE_RECORD',
    };
  }
  const field = fields[0];
  return {
    status: HttpStatus.CONFLICT,
    message: fieldMessages[field] || `This ${field} is already in use`,
    errorCode: 'DUPLICATE_FIELD',
    field,
  };
}

function handlePrismaError(exception: Prisma.PrismaClientKnownRequestError): {
  status: number;
  message: string;
  errorCode: string;
} {
  if (exception.code === 'P2025') {
    return {
      status: HttpStatus.NOT_FOUND,
      message: t('common.database.recordNotFound', 'The requested record was not found'),
      errorCode: exception.code,
    };
  }

  const SERVER_FAULT_CODES = new Set(['P2010', 'P2021', 'P2022', 'P2023', 'P2024', 'P2026']);
  if (SERVER_FAULT_CODES.has(exception.code)) {
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      message: t('common.errors.internalServerError', 'Internal server error'),
      errorCode: exception.code,
    };
  }

  const errorMessages: Record<string, string> = {
    P2000: 'The provided value is too long for this field',
    P2001: 'The record you are looking for does not exist',
    P2003: 'Foreign key constraint failed',
    P2004: 'A database constraint failed',
    P2011: 'Null constraint violation',
    P2012: 'Missing a required value',
    P2013: 'Missing the required argument',
    P2014: 'The change would violate the required relation',
    P2015: 'A related record could not be found',
    P2016: 'Query interpretation error',
    P2017: 'The records are not connected',
    P2018: 'The required connected records were not found',
    P2019: 'Input error',
    P2020: 'Value out of range for the type',
  };
  return {
    status: HttpStatus.BAD_REQUEST,
    message:
      errorMessages[exception.code] ||
      t('common.database.generic', 'A database error occurred. Please try again later'),
    errorCode: exception.code,
  };
}

function formatArrayMessagesToErrors(messages: string[]): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  for (const msg of messages) {
    const match = msg.match(/^([^:]+):\s*(.+)$/);
    const key = match ? match[1].trim() : 'validation';
    (errors[key] ??= []).push(match ? match[2].trim() : msg);
  }
  return errors;
}
