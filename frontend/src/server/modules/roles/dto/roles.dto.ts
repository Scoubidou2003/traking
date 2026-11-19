import {
  ArrayMaxSize,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { ApiProperty } from '@/server/openapi/decorators';
import { PermissionDto } from '@/server/modules/permissions/dto/permissions.dto';

export class CreateRoleDto {
  @ApiProperty({ example: 'EDITOR' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  name: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(280)
  description?: string;

  @ApiProperty({ required: false, type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  permissionIds?: string[];
}

export class UpdateRoleDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  name?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(280)
  description?: string;
}

export class SetRolePermissionsDto {
  @ApiProperty({ type: [String], description: 'Replace the role permissions with this set' })
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  permissionIds: string[];
}

/** One permission granted to a role, as embedded in the role's join rows. */
export class RolePermissionDto {
  @ApiProperty({ type: PermissionDto })
  permission: PermissionDto;
}

/**
 * A role together with the permissions it grants.
 *
 * `rank` is the authority hierarchy: a caller needs a strictly higher rank to
 * grant this role or to manage an account holding it.
 */
export class RoleDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'ADMIN' })
  name: string;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({
    description: 'Authority level. SYSTEM_ADMIN 100, SUPER_ADMIN 80, ADMIN 60, USER 10.',
    example: 60,
  })
  rank: number;

  @ApiProperty({ description: 'Seeded by the platform; cannot be deleted.' })
  isSystem: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: [RolePermissionDto], description: 'Permissions this role grants.' })
  permissions: RolePermissionDto[];
}
