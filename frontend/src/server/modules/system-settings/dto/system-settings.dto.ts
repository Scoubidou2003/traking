import { ApiProperty, ApiPropertyOptional } from '@/server/openapi/decorators';
import { SettingValueType } from '@prisma/client';
import {
  Allow,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

/**
 * Dot-namespaced segments, each starting lowercase and otherwise camelCase —
 * e.g. `security.session.idleTimeoutMinutes`. Keeps keys greppable and
 * groupable by domain while matching the seeded catalogue.
 */
const KEY_PATTERN = /^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)*$/;

export class UpsertSystemSettingDto {
  @ApiProperty({
    example: 'security.session.idleTimeoutMinutes',
    description: 'Dot-namespaced key, lowercase alphanumeric segments.',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(KEY_PATTERN, {
    message:
      'key must be dot-namespaced camelCase segments, e.g. "security.session.idleTimeoutMinutes"',
  })
  key: string;

  @ApiProperty({
    description:
      'The value. Any JSON type; must match valueType (a NUMBER setting must ' +
      'receive a number, not a numeric string).',
    example: 30,
  })
  // @Allow() carries no constraint — it exists so the global ValidationPipe's
  // `whitelist` keeps this property. Without a decorator class-validator strips
  // it and `forbidNonWhitelisted` then rejects the request outright. The actual
  // shape is enforced against `valueType` in the service.
  @Allow()
  value: unknown;

  @ApiPropertyOptional({ enum: SettingValueType, default: SettingValueType.STRING })
  @IsOptional()
  @IsEnum(SettingValueType)
  valueType?: SettingValueType;

  @ApiPropertyOptional({ description: 'What this setting controls.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({
    description: 'Redact the value for callers without system:settings:manage.',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  isSecret?: boolean;
}

export class SystemSettingDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  key: string;

  @ApiProperty({
    description: 'Redacted to null for callers holding only system:settings:read.',
  })
  value: unknown;

  @ApiProperty({ enum: SettingValueType })
  valueType: SettingValueType;

  @ApiProperty({ nullable: true })
  description: string | null;

  @ApiProperty()
  isSecret: boolean;

  @ApiProperty({ description: 'Seeded rows the platform relies on; editable but not deletable.' })
  isSystem: boolean;

  @ApiProperty({ nullable: true })
  updatedBy: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}
