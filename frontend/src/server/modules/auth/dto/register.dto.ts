import { IsEmail, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty } from '@/server/openapi/decorators';
import { IsStrongPassword } from '@/server/modules/auth/validators/is-strong-password.decorator';

export class RegisterDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({
    example: 'CorrectHorseBatteryStaple!1',
    description: 'Min 10 chars, must include upper, lower, digit, and symbol',
  })
  @IsString()
  @IsStrongPassword()
  @MaxLength(128)
  password: string;

  @ApiProperty({ required: false, example: 'Jane' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  firstName?: string;

  @ApiProperty({ required: false, example: 'Doe' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  lastName?: string;
}
