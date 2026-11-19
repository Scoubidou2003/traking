import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@/server/openapi/decorators';

/** DTOs the backend declared inside its dispatch controller, unchanged. */
export class AssignDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  shipmentIds: string[];

  @ApiProperty({ format: 'uuid' }) @IsUUID() courierId: string;
}

export class UnassignDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() shipmentId: string;
}

export class PlaceDto {
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number;
}

export class DemoDto {
  @ApiPropertyOptional({ example: 40 })
  @IsOptional()
  @IsNumber()
  @Min(10)
  @Max(110)
  speedKmh?: number;
}

export class GeoSearchQueryDto {
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(200) q: string;
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat?: number;
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng?: number;
}

export class GeoReverseQueryDto {
  @ApiProperty() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat: number;
  @ApiProperty() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng: number;
}
