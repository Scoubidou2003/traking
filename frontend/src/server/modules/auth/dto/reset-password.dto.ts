import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { ApiProperty } from '@/server/openapi/decorators';
import { IsStrongPassword } from '@/server/modules/auth/validators/is-strong-password.decorator';

export class ResetPasswordDto {
  @ApiProperty({ description: 'Opaque token from the password-reset email' })
  @IsString()
  @IsNotEmpty()
  token: string;

  @ApiProperty({
    example: 'CorrectHorseBatteryStaple!1',
    description: 'Min 10 chars, must include upper, lower, digit, and symbol',
  })
  @IsString()
  @IsStrongPassword()
  @MaxLength(128)
  newPassword: string;
}
