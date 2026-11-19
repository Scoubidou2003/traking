import { ApiProperty } from '@/server/openapi/decorators';

/** An uploaded file's metadata. The bytes live in object storage, not here. */
export class FileDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid', description: 'Account that owns the file.' })
  userId: string;

  @ApiProperty({
    description: 'Object-storage key. Always prefixed per account, server-side.',
    example: 'accounts/9f1c…/8a2b…-report.pdf',
  })
  storageKey: string;

  @ApiProperty({ example: 'report.pdf' })
  filename: string;

  @ApiProperty({ example: 'application/pdf' })
  mimeType: string;

  @ApiProperty({ description: 'Size in bytes.', example: 148_231 })
  size: number;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

/** A short-lived presigned URL for downloading one file. */
export class FileDownloadDto {
  @ApiProperty({
    description: 'Presigned URL. Expires shortly — fetch it per download, never cache it.',
    example: 'https://bucket.s3.amazonaws.com/accounts/…?X-Amz-Signature=…',
  })
  url: string;

  @ApiProperty({ example: 'report.pdf' })
  filename: string;

  @ApiProperty({ example: 'application/pdf' })
  mimeType: string;

  @ApiProperty({ example: 148_231 })
  size: number;
}
