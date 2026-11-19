import { ApiProperty } from '@/server/openapi/decorators';

/**
 * One archived log bundle in object storage.
 *
 * Archives are gzipped JSONL, written nightly: application logs and the audit
 * trail are separate trails on separate schedules, selected via `?type=`.
 */
export class LogArchiveDto {
  @ApiProperty({
    description: 'Object key. Pass it to /logs/archives/download to get a URL.',
    example: 'archives/audit-logs/2026-08-18-1789567920.jsonl.gz',
  })
  key: string;

  @ApiProperty({ description: 'Size in bytes.', example: 2_481_004 })
  size: number;

  @ApiProperty({
    type: String,
    format: 'date-time',
    required: false,
    description: 'Reported only when the storage provider supplies it.',
  })
  lastModified?: Date;
}

/** A short-lived presigned URL for one archive object. */
export class LogArchiveDownloadDto {
  @ApiProperty({
    description: 'Presigned URL. Expires shortly — resolve it per download.',
    example: 'https://bucket.s3.amazonaws.com/archives/…?X-Amz-Signature=…',
  })
  url: string;
}
