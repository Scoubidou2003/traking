import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { ApiProperty } from '@/server/openapi/decorators';
import { LoginMethod, UserType } from '@prisma/client';

/**
 * Admin-facing user management DTOs (create / update / role assignment).
 * These carry privileged fields (isActive, roleIds) and are only reachable
 * through the permission-guarded management routes on /users — they are NOT
 * the self-service profile DTO (see update-profile.dto.ts).
 *
 * A user's privilege comes entirely from the roles granted (roleIds); there is
 * no "kind" — the actor may only grant roles below their own rank.
 */
export class CreateUserDto {
  @ApiProperty({ example: 'jane.admin@example.com' })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  firstName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  lastName?: string;

  @ApiProperty({ required: false, type: [String], description: 'Role ids to grant' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  roleIds?: string[];

  @ApiProperty({
    enum: LoginMethod,
    required: false,
    description: 'PASSWORD (default), OTP, or BOTH. OTP-only accounts get no temp password.',
  })
  @IsOptional()
  @IsEnum(LoginMethod)
  loginMethod?: LoginMethod;
}

export class UpdateUserDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  firstName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  lastName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(280)
  bio?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiProperty({ enum: LoginMethod, required: false })
  @IsOptional()
  @IsEnum(LoginMethod)
  loginMethod?: LoginMethod;
}

export class SetUserRolesDto {
  @ApiProperty({ type: [String], description: 'Replace the account roles with this set' })
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique()
  @ArrayMinSize(0)
  @IsUUID('all', { each: true })
  roleIds: string[];
}

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

/** A role as embedded in a user row — id and name only, never its permissions. */
export class UserRoleRefDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'ADMIN' })
  name: string;
}

/**
 * An account as returned by the management endpoints.
 *
 * This is the projection in `UsersService.project()`, not the raw row: the
 * password hash, MFA secret and token columns are never exposed.
 */
export class UserDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'email', example: 'jane.doe@company.com' })
  email: string;

  @ApiProperty({
    enum: UserType,
    description: 'SYSTEM operates the platform control plane; MEMBER lives in a tenant.',
  })
  type: UserType;

  @ApiProperty({ description: 'False once the account has been disabled.' })
  isActive: boolean;

  @ApiProperty()
  isEmailVerified: boolean;

  @ApiProperty({
    description:
      'While true every route except /auth/change-initial-password is rejected ' +
      'for this account (admin first-sign-in lockout).',
  })
  mustChangePassword: boolean;

  @ApiProperty({ enum: LoginMethod, description: 'How this account may authenticate.' })
  loginMethod: LoginMethod;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastLoginAt: Date | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, nullable: true, example: 'Jane' })
  firstName: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'Doe' })
  lastName: string | null;

  @ApiProperty({ type: [UserRoleRefDto], description: 'Roles granted to this account.' })
  roles: UserRoleRefDto[];
}
