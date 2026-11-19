import { IsEmail, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@/server/openapi/decorators';
import { IsStrongPassword } from '@/server/modules/auth/validators/is-strong-password.decorator';

export class ChangePasswordDto {
  @ApiProperty({ description: 'Current account password' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  currentPassword: string;

  @ApiProperty({
    example: 'CorrectHorseBatteryStaple!1',
    description: 'Min 10 chars, must include upper, lower, digit, and symbol',
  })
  @IsString()
  @IsStrongPassword()
  @MaxLength(128)
  newPassword: string;
}

/**
 * First-login credential change. Extends the password change with an optional
 * email personalisation, only honoured while the account still carries one of
 * the seed's base/default emails.
 */
export class ChangeInitialCredentialsDto extends ChangePasswordDto {
  @ApiPropertyOptional({
    example: 'jane.doe@company.com',
    description:
      'Optional. Replace the still-default seed email with your own. Only ' +
      'accepted while the account carries a base seed email.',
  })
  @IsOptional()
  @IsEmail()
  newEmail?: string;
}
