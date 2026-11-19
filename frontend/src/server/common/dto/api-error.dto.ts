import { ApiProperty, ApiPropertyOptional } from '@/server/openapi/decorators';

/**
 * The error envelope every failure carries, produced by AllExceptionsFilter.
 *
 * Branch on `errorCode`, never on `message` — the message is translated per the
 * request's language, the code is stable.
 *
 * The health endpoints are the one documented exception: they answer
 * `{ status, details }` on both 200 and 503 and never reach the filter.
 */
export class ErrorResponseDto {
  @ApiProperty({ example: 404 })
  statusCode: number;

  @ApiProperty({ format: 'date-time', example: '2026-01-18T10:30:00.000Z' })
  timestamp: string;

  @ApiProperty({ example: '/api/v1/users/9f1c…' })
  path: string;

  @ApiProperty({ example: 'GET' })
  method: string;

  @ApiProperty({
    description: 'Human-readable, translated. Do not parse it.',
    example: 'User not found',
  })
  message: string;

  @ApiProperty({
    description: 'Stable machine-readable discriminator. Branch on this.',
    example: 'NotFoundException',
  })
  errorCode: string;

  @ApiPropertyOptional({
    description: 'Correlation id — quote it when reporting a problem.',
    example: 'c8d8152c-f213-449d-a5aa-2eb723a97c76',
  })
  requestId?: string;

  @ApiPropertyOptional({
    description: 'Offending field on a unique-constraint violation.',
    example: 'email',
  })
  field?: string;
}

/** A 400 from the global ValidationPipe, with per-field messages. */
export class ValidationErrorResponseDto extends ErrorResponseDto {
  @ApiProperty({ example: 'ValidationError' })
  declare errorCode: string;

  @ApiProperty({
    description: 'Field name to the list of rules it failed.',
    example: {
      email: ['email must be an email'],
      newPassword: [
        'Password must be at least 10 characters and include uppercase, lowercase, digit and symbol',
      ],
    },
    additionalProperties: { type: 'array', items: { type: 'string' } },
  })
  errors: Record<string, string[]>;
}

/** The uniform `{ message }` acknowledgement returned by write endpoints. */
export class MessageResponseDto {
  @ApiProperty({ example: 'Operation completed successfully.' })
  message: string;
}
