import { ApiProperty, ApiPropertyOptional } from '@/server/openapi/decorators';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { TourStatus } from '@prisma/client';
import { PaginationDto } from '@/server/common/dto/pagination.dto';

export class CreateTourDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() courierId: string;
  @ApiProperty({ example: '2026-11-03', description: 'Planned day (organization local date).' })
  @IsDateString()
  plannedDate: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() agencyId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) notes?: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'Shipments to put in the tour, in delivery order.',
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(300)
  @IsUUID('all', { each: true })
  shipmentIds?: string[];
}

export class AddStopsDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(300)
  @IsUUID('all', { each: true })
  shipmentIds: string[];
}

export class ReorderStopsDto {
  @ApiProperty({
    type: [String],
    description: 'Every PENDING shipment of the tour, in the new order.',
  })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(300)
  @IsUUID('all', { each: true })
  shipmentIds: string[];
}

export class ListToursQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: TourStatus }) @IsOptional() @IsEnum(TourStatus) status?: TourStatus;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() courierId?: string;
  @ApiPropertyOptional({ example: '2026-11-03' }) @IsOptional() @IsDateString() date?: string;
}

export class TourReasonDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) reason?: string;
}
