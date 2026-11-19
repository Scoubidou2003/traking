import { ApiProperty } from '@/server/openapi/decorators';

/** One indicator's verdict. */
export class HealthIndicatorDto {
  @ApiProperty({ enum: ['up', 'down'], example: 'up' })
  status: 'up' | 'down';

  @ApiProperty({
    required: false,
    description: 'Why the indicator is down. Absent when it is up.',
    example: 'storage unreachable',
  })
  message?: string;

  @ApiProperty({
    required: false,
    description: 'Probe duration in milliseconds, where the indicator measures it.',
    example: 8,
  })
  responseTime?: number;
}

/**
 * The health payload.
 *
 * Deliberately the SAME shape on 200 and 503 — the controller catches
 * Terminus's exception and sets the status itself, so the global error envelope
 * never applies here and a probe can parse one shape unconditionally.
 *
 * `details` is keyed by indicator name. Which keys appear depends on what the
 * deployment actually depends on: `database`, `memory_heap`, `memory_rss`,
 * `storage` and `smtp` ship by default.
 */
export class HealthSummaryDto {
  @ApiProperty({
    enum: ['ok', 'error'],
    description: "'error' when any indicator is down — the response is then 503.",
    example: 'ok',
  })
  status: 'ok' | 'error';

  @ApiProperty({
    description: 'Per-indicator verdicts, keyed by indicator name.',
    type: 'object',
    additionalProperties: { $ref: '#/components/schemas/HealthIndicatorDto' },
    example: {
      database: { status: 'up', responseTime: 8 },
      memory_heap: { status: 'up' },
      memory_rss: { status: 'up' },
      storage: { status: 'down', message: 'storage unreachable', responseTime: 2 },
      smtp: { status: 'up', responseTime: 1459 },
    },
  })
  details: Record<string, HealthIndicatorDto>;
}
