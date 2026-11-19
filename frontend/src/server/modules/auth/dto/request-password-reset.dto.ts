import { IsEmail, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@/server/openapi/decorators';

export class RequestPasswordResetDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  @IsNotEmpty()
  email: string;
}
