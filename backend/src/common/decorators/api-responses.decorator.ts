import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ErrorResponseDto, ValidationErrorResponseDto } from '../dto/api-error.dto';

/**
 * The failures every authenticated route can return, documented once.
 *
 * Applied to a controller CLASS so all its routes inherit them, instead of
 * repeating four decorators on every handler. Every response uses the same
 * envelope, so a client writes one error path.
 */
export const ApiAuthErrors = (): ClassDecorator & MethodDecorator =>
  applyDecorators(
    ApiUnauthorizedResponse({
      description: 'Missing, expired or invalid access token.',
      type: ErrorResponseDto,
    }),
    ApiForbiddenResponse({
      description:
        'Authenticated but not permitted: the required permission is missing, the ' +
        'target outranks you, or the initial password has not been changed yet.',
      type: ErrorResponseDto,
    }),
    ApiTooManyRequestsResponse({
      description: 'Rate limit exceeded.',
      type: ErrorResponseDto,
    }),
  );

/** A 400 from the global ValidationPipe. Use on routes that accept a body. */
export const ApiValidationError = (): MethodDecorator =>
  ApiBadRequestResponse({
    description: 'The payload failed validation — see `errors` for per-field messages.',
    type: ValidationErrorResponseDto,
  });

/** A 404 for routes addressing a single resource. */
export const ApiNotFound = (resource: string): MethodDecorator =>
  ApiNotFoundResponse({
    description: `No ${resource} with that identifier.`,
    type: ErrorResponseDto,
  });
