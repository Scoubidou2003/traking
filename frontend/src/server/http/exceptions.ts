/**
 * HTTP exceptions. Same classes, bodies and status codes as the NestJS
 * backend (common/exceptions/custom-exceptions.ts, on top of Nest's
 * HttpException), so error responses stay byte-for-byte compatible.
 *
 * Each class sets `name` explicitly: production bundles are minified, so the
 * error filter cannot rely on `constructor.name` as NestJS did.
 */
export enum HttpStatus {
  CONTINUE = 100,
  SWITCHING_PROTOCOLS = 101,
  PROCESSING = 102,
  EARLYHINTS = 103,
  OK = 200,
  CREATED = 201,
  ACCEPTED = 202,
  NON_AUTHORITATIVE_INFORMATION = 203,
  NO_CONTENT = 204,
  RESET_CONTENT = 205,
  PARTIAL_CONTENT = 206,
  MULTI_STATUS = 207,
  ALREADY_REPORTED = 208,
  CONTENT_DIFFERENT = 210,
  AMBIGUOUS = 300,
  MOVED_PERMANENTLY = 301,
  FOUND = 302,
  SEE_OTHER = 303,
  NOT_MODIFIED = 304,
  TEMPORARY_REDIRECT = 307,
  PERMANENT_REDIRECT = 308,
  BAD_REQUEST = 400,
  UNAUTHORIZED = 401,
  PAYMENT_REQUIRED = 402,
  FORBIDDEN = 403,
  NOT_FOUND = 404,
  METHOD_NOT_ALLOWED = 405,
  NOT_ACCEPTABLE = 406,
  PROXY_AUTHENTICATION_REQUIRED = 407,
  REQUEST_TIMEOUT = 408,
  CONFLICT = 409,
  GONE = 410,
  LENGTH_REQUIRED = 411,
  PRECONDITION_FAILED = 412,
  PAYLOAD_TOO_LARGE = 413,
  URI_TOO_LONG = 414,
  UNSUPPORTED_MEDIA_TYPE = 415,
  REQUESTED_RANGE_NOT_SATISFIABLE = 416,
  EXPECTATION_FAILED = 417,
  I_AM_A_TEAPOT = 418,
  MISDIRECTED = 421,
  UNPROCESSABLE_ENTITY = 422,
  LOCKED = 423,
  FAILED_DEPENDENCY = 424,
  PRECONDITION_REQUIRED = 428,
  TOO_MANY_REQUESTS = 429,
  UNRECOVERABLE_ERROR = 456,
  INTERNAL_SERVER_ERROR = 500,
  NOT_IMPLEMENTED = 501,
  BAD_GATEWAY = 502,
  SERVICE_UNAVAILABLE = 503,
  GATEWAY_TIMEOUT = 504,
  HTTP_VERSION_NOT_SUPPORTED = 505,
  INSUFFICIENT_STORAGE = 507,
  LOOP_DETECTED = 508,
}

export type HttpExceptionBody = string | Record<string, unknown>;

/** Equivalent of @nestjs/common's HttpException. */
export class HttpException extends Error {
  constructor(
    private readonly response: HttpExceptionBody,
    private readonly status: number
  ) {
    super(
      typeof response === 'string'
        ? response
        : typeof response.message === 'string'
          ? response.message
          : 'Http Exception'
    );
    this.name = 'HttpException';
  }

  getStatus(): number {
    return this.status;
  }

  getResponse(): HttpExceptionBody {
    return this.response;
  }
}

export class UnauthorizedException extends HttpException {
  constructor(message: string = 'Unauthorized') {
    super({ statusCode: HttpStatus.UNAUTHORIZED, message, error: 'Unauthorized' }, 401);
    this.name = 'UnauthorizedException';
  }
}

export class AccountLockedException extends HttpException {
  constructor(message: string, retryAfterSeconds: number) {
    super(
      {
        statusCode: HttpStatus.UNAUTHORIZED,
        message,
        error: 'Unauthorized',
        errorCode: 'ACCOUNT_LOCKED',
        retryAfterSeconds,
      },
      HttpStatus.UNAUTHORIZED
    );
    this.name = 'AccountLockedException';
  }
}

export class ForbiddenException extends HttpException {
  constructor(message: string = 'Forbidden', code?: string) {
    super(
      {
        statusCode: HttpStatus.FORBIDDEN,
        message,
        error: 'Forbidden',
        ...(code && { errorCode: code }),
      },
      HttpStatus.FORBIDDEN
    );
    this.name = 'ForbiddenException';
  }
}

export class NotFoundException extends HttpException {
  constructor(message: string = 'Resource not found') {
    super({ statusCode: HttpStatus.NOT_FOUND, message, error: 'Not Found' }, 404);
    this.name = 'NotFoundException';
  }
}

export class ConflictException extends HttpException {
  constructor(message: string = 'Conflict') {
    super({ statusCode: HttpStatus.CONFLICT, message, error: 'Conflict' }, 409);
    this.name = 'ConflictException';
  }
}

export class BadRequestException extends HttpException {
  constructor(message: string = 'Bad Request', errors?: Record<string, string[]>) {
    super(
      {
        statusCode: HttpStatus.BAD_REQUEST,
        message,
        errorCode: 'BadRequest',
        ...(errors && { errors }),
      },
      HttpStatus.BAD_REQUEST
    );
    this.name = 'BadRequestException';
  }
}

export class InternalServerErrorException extends HttpException {
  constructor(message: string = 'Internal Server Error') {
    super(
      { statusCode: HttpStatus.INTERNAL_SERVER_ERROR, message, error: 'Internal Server Error' },
      HttpStatus.INTERNAL_SERVER_ERROR
    );
    this.name = 'InternalServerErrorException';
  }
}

export class UnprocessableEntityException extends HttpException {
  constructor(message: string = 'Unprocessable Entity') {
    super(
      { statusCode: HttpStatus.UNPROCESSABLE_ENTITY, message, error: 'Unprocessable Entity' },
      HttpStatus.UNPROCESSABLE_ENTITY
    );
    this.name = 'UnprocessableEntityException';
  }
}

export class UnsupportedMediaTypeException extends HttpException {
  constructor(message: string = 'Unsupported Media Type') {
    super(
      { statusCode: HttpStatus.UNSUPPORTED_MEDIA_TYPE, message, error: 'Unsupported Media Type' },
      HttpStatus.UNSUPPORTED_MEDIA_TYPE
    );
    this.name = 'UnsupportedMediaTypeException';
  }
}

export class PayloadTooLargeException extends HttpException {
  constructor(message: string = 'Payload Too Large') {
    super(
      { statusCode: HttpStatus.PAYLOAD_TOO_LARGE, message, error: 'Payload Too Large' },
      HttpStatus.PAYLOAD_TOO_LARGE
    );
    this.name = 'PayloadTooLargeException';
  }
}

export class BusinessRuleException extends HttpException {
  constructor(
    message: string,
    errorCode: string,
    status: HttpStatus = HttpStatus.CONFLICT,
    details?: Record<string, unknown>
  ) {
    super(
      {
        statusCode: status,
        message,
        error: 'Business Rule Violation',
        errorCode,
        ...(details && { details }),
      },
      status
    );
    this.name = 'BusinessRuleException';
  }
}

/**
 * Equivalent of @nestjs/common's ServiceUnavailableException as used by the
 * health checks: an object argument becomes the response body as-is.
 */
export class ServiceUnavailableException extends HttpException {
  constructor(objectOrMessage?: Record<string, unknown> | string) {
    super(
      objectOrMessage && typeof objectOrMessage === 'object'
        ? objectOrMessage
        : {
            statusCode: HttpStatus.SERVICE_UNAVAILABLE,
            message: objectOrMessage ?? 'Service Unavailable',
            error: 'Service Unavailable',
          },
      HttpStatus.SERVICE_UNAVAILABLE
    );
    this.name = 'ServiceUnavailableException';
  }
}

/** Equivalent of @nestjs/throttler's ThrottlerException (429). */
export class ThrottlerException extends HttpException {
  constructor(message: string = 'ThrottlerException: Too Many Requests') {
    super(message, HttpStatus.TOO_MANY_REQUESTS);
    this.name = 'ThrottlerException';
  }
}
