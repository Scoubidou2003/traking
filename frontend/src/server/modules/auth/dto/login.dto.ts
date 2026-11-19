import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { ApiProperty } from '@/server/openapi/decorators';

export class LoginDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({ example: 'CorrectHorseBatteryStaple!1' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password: string;
}
