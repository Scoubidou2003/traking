import { ApiProperty, ApiPropertyOptional } from '@/server/openapi/decorators';
import {
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

const PHONE = /^\+[1-9]\d{5,14}$/;

export class CreateCourierDto {
  @ApiProperty() @IsEmail() @MaxLength(160) email: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(80) firstName: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(80) lastName: string;
  @ApiPropertyOptional({ example: '+33612345678' }) @IsOptional() @Matches(PHONE) phone?: string;
  @ApiPropertyOptional({ example: 'Utility van' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  vehicleType?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() agencyId?: string;
}

export class UpdateCourierDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  displayName?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(PHONE) phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) vehicleType?: string;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  agencyId?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}
