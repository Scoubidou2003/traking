import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { ContactKind, RequestStatus } from '@prisma/client';
import { ApiPropertyOptional } from '@/server/openapi/decorators';
import { PointsQueryDto } from './public-services.dto';

/**
 * Query and body DTOs that the backend declared inside its public-services
 * controller file, unchanged.
 */
export class TokenQueryDto {
  @IsString()
  @MaxLength(400)
  token: string;
}

export class OptionalTokenQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(400)
  token?: string;
}

export class HandleRequestDto {
  @IsEnum(RequestStatus) status: RequestStatus;
}

export class InboxQueryDto {
  @ApiPropertyOptional({ enum: RequestStatus })
  @IsOptional()
  @IsEnum(RequestStatus)
  status?: RequestStatus;
  @ApiPropertyOptional({ enum: ContactKind }) @IsOptional() @IsEnum(ContactKind) kind?: ContactKind;
}

export class CarrierPointsQueryDto extends PointsQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsString() carrierId?: string;
}
