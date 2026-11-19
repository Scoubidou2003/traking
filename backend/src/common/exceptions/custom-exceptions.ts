import { HttpException, HttpStatus } from '@nestjs/common';

export class UnauthorizedException extends HttpException {
  constructor(message: string = 'Unauthorized') {
    super(
      {
        statusCode: HttpStatus.UNAUTHORIZED,
        message,
        error: 'Unauthorized',
      },
      HttpStatus.UNAUTHORIZED,
    );
  }
}

/**
 * 401 for an account inside a failed-login lockout window. Carries
 * `retryAfterSeconds`, which `AllExceptionsFilter` sends as a `Retry-After`
 * header — the same header the throttler sets on a 429 — so clients handle
 * both waits the same way.
 */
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
      HttpStatus.UNAUTHORIZED,
    );
  }
}

export class ForbiddenException extends HttpException {
  /**
   * @param code optional machine-readable code (e.g. `STEP_UP_REQUIRED`) so the
   *   frontend can react programmatically instead of parsing the message.
   */
  constructor(message: string = 'Forbidden', code?: string) {
    super(
      {
        statusCode: HttpStatus.FORBIDDEN,
        message,
        error: 'Forbidden',
        ...(code && { errorCode: code }),
      },
      HttpStatus.FORBIDDEN,
    );
  }
}

export class NotFoundException extends HttpException {
  constructor(message: string = 'Resource not found') {
    super(
      {
        statusCode: HttpStatus.NOT_FOUND,
        message,
        error: 'Not Found',
      },
      HttpStatus.NOT_FOUND,
    );
  }
}

export class ConflictException extends HttpException {
  constructor(message: string = 'Conflict') {
    super(
      {
        statusCode: HttpStatus.CONFLICT,
        message,
        error: 'Conflict',
      },
      HttpStatus.CONFLICT,
    );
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
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class InternalServerErrorException extends HttpException {
  constructor(message: string = 'Internal Server Error') {
    super(
      {
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message,
        error: 'Internal Server Error',
      },
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
  }
}

export class UnprocessableEntityException extends HttpException {
  constructor(message: string = 'Unprocessable Entity') {
    super(
      {
        statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        message,
        error: 'Unprocessable Entity',
      },
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }
}

export class UnsupportedMediaTypeException extends HttpException {
  constructor(message: string = 'Unsupported Media Type') {
    super(
      {
        statusCode: HttpStatus.UNSUPPORTED_MEDIA_TYPE,
        message,
        error: 'Unsupported Media Type',
      },
      HttpStatus.UNSUPPORTED_MEDIA_TYPE,
    );
  }
}

export class PayloadTooLargeException extends HttpException {
  constructor(message: string = 'Payload Too Large') {
    super(
      {
        statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
        message,
        error: 'Payload Too Large',
      },
      HttpStatus.PAYLOAD_TOO_LARGE,
    );
  }
}

/**
 * A business rule refused the operation (illegal status transition, missing
 * proof, tour not started…). `errorCode` is machine-readable so clients can
 * react without parsing the localized message; defaults to 409 Conflict
 * because these are almost always "the resource is not in the right state".
 */
export class BusinessRuleException extends HttpException {
  constructor(
    message: string,
    errorCode: string,
    status: HttpStatus = HttpStatus.CONFLICT,
    details?: Record<string, unknown>,
  ) {
    super(
      {
        statusCode: status,
        message,
        error: 'Business Rule Violation',
        errorCode,
        ...(details && { details }),
      },
      status,
    );
  }
}
