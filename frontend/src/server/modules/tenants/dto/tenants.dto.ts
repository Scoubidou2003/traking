import { IsBoolean, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { ApiProperty } from '@/server/openapi/decorators';
import { PaginationDto } from '@/server/common/dto/pagination.dto';

const SLUG_PATTERN = /^[a-z][a-z0-9-]*$/;

export class CreateTenantDto {
  @ApiProperty({ example: 'Acme Corp' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @ApiProperty({
    example: 'acme',
    description: 'Unique, URL-safe identifier (lowercase, hyphens).',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  @Matches(SLUG_PATTERN, { message: 'slug must be lowercase letters, digits and hyphens' })
  slug: string;
}

export class UpdateTenantDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @ApiProperty({ required: false, description: 'Deactivate/reactivate the tenant.' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ListTenantsQueryDto extends PaginationDto {}

/** A tenant in the platform registry. */
export class TenantDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Acme Corporation' })
  name: string;

  @ApiProperty({ description: 'Unique, URL-safe identifier.', example: 'acme' })
  slug: string;

  @ApiProperty({ description: 'Deactivating blocks its members without deleting data.' })
  isActive: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Set when soft-deleted; such tenants are hidden from listings.',
  })
  deletedAt: Date | null;
}
