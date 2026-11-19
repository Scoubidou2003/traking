import { Type } from 'class-transformer';
import { IsNumber, Max, Min } from 'class-validator';
import { ApiProperty } from '@/server/openapi/decorators';

/** Query of GET /locations/simulator/route (declared in the backend's LocationsModule). */
export class SimulatorRouteQueryDto {
  @ApiProperty() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) fromLat: number;
  @ApiProperty() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) fromLng: number;
  @ApiProperty() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) toLat: number;
  @ApiProperty() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) toLng: number;
}
