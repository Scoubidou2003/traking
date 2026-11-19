import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { ApiProperty } from '@/server/openapi/decorators';
import { PaginationDto } from '@/server/common/dto/pagination.dto';
import { FEATURE_KEY_PATTERN } from '@/server/modules/feature-flags/feature-flags.constants';

export class CreateFeatureFlagDto {
  @ApiProperty({
    example: 'beta.new-dashboard',
    description:
      'Dot-namespaced key. A single segment ("beta") is a module; a dotted key ("beta.new-dashboard") is a sub-feature of it.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  @Matches(FEATURE_KEY_PATTERN, {
    message: 'key must be dot-namespaced lowercase segments, e.g. "billing" or "billing.invoices"',
  })
  key: string;

  @ApiProperty({ required: false, example: 'Redesigned analytics dashboard (beta)' })
  @IsOptional()
  @IsString()
  @MaxLength(280)
  description?: string;

  @ApiProperty({
    required: false,
    default: false,
    description:
      'Global default. Leave false for a closed beta and enable per-account via overrides.',
  })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class UpdateFeatureFlagDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(280)
  description?: string;

  @ApiProperty({
    required: false,
    description: 'Toggle the global default. Setting false is an instant kill-switch for everyone.',
  })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class SetFeatureOverrideDto {
  @ApiProperty({ format: 'uuid', description: 'User the override applies to.' })
  @IsUUID()
  userId: string;

  @ApiProperty({
    description: 'Force the flag ON (true) or OFF (false) for this account, beating the default.',
  })
  @IsBoolean()
  enabled: boolean;
}

export class ListOverridesQueryDto extends PaginationDto {}

/**
 * A feature-flag definition.
 *
 * `enabled` is the GLOBAL default only — a per-user override beats it, so this
 * alone does not tell you what a given account sees. Resolve that with
 * `GET /features`.
 */
export class FeatureFlagDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({
    description: 'Dot-namespaced. A sub-feature is ON only if every ancestor is ON too.',
    example: 'beta.new-dashboard',
  })
  key: string;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ description: 'Global default. Setting false is an instant kill-switch.' })
  enabled: boolean;

  @ApiProperty({ description: 'Seeded by the platform; cannot be deleted.' })
  isSystem: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}

/** A per-account override, which takes precedence over the global default. */
export class FeatureFlagOverrideDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid', description: 'Account the override applies to.' })
  userId: string;

  @ApiProperty({ description: 'Forces the flag ON (true) or OFF (false) for this account.' })
  enabled: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}
