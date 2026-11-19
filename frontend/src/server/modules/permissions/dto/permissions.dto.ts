import { IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { ApiProperty } from '@/server/openapi/decorators';

export class CreatePermissionDto {
  @ApiProperty({ example: 'posts:read' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  @Matches(/^[a-z][a-z0-9]*(?::[a-z][a-z0-9]*)+$/, {
    message: 'Permission name must follow lowercase resource:action[:scope] format',
  })
  name: string;

  @ApiProperty({ example: 'posts' })
  @IsString()
  @MaxLength(64)
  resource: string;

  @ApiProperty({ example: 'read' })
  @IsString()
  @MaxLength(40)
  action: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(280)
  description?: string;
}

/**
 * A permission in the catalogue.
 *
 * `name` is the value guards check and is always `resource:action[:scope]`;
 * `resource` and `action` are the same value split for grouping and filtering.
 */
export class PermissionDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'users:read' })
  name: string;

  @ApiProperty({ example: 'users' })
  resource: string;

  @ApiProperty({ example: 'read' })
  action: string;

  @ApiProperty({ type: String, nullable: true, example: 'List/read any account' })
  description: string | null;

  @ApiProperty({ description: 'Seeded by the platform; cannot be deleted.' })
  isSystem: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}
