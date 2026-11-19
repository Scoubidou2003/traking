import { ApiProperty } from '@/server/openapi/decorators';
import { UserType } from '@prisma/client';

export class AuthenticatedUserDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  email: string;

  @ApiProperty({ enum: UserType })
  type: UserType;

  @ApiProperty()
  isEmailVerified: boolean;

  @ApiProperty()
  mustChangePassword: boolean;

  @ApiProperty({
    description:
      'True while the first-login change is pending on a still-default seed email, ' +
      'i.e. POST /auth/change-initial-password will accept `newEmail`.',
  })
  canPersonalizeEmail: boolean;

  @ApiProperty({ type: [String] })
  roles: string[];

  @ApiProperty({ type: [String] })
  permissions: string[];

  @ApiProperty({ required: false })
  firstName?: string;

  @ApiProperty({ required: false })
  lastName?: string;
}

export class LoginResponseDto {
  @ApiProperty({ description: 'JWT access token' })
  accessToken: string;

  @ApiProperty({ type: AuthenticatedUserDto })
  user: AuthenticatedUserDto;
}

export class RefreshResponseDto {
  @ApiProperty({ description: 'New JWT access token' })
  accessToken: string;
}

export class MessageResponseDto {
  @ApiProperty()
  message: string;
}
