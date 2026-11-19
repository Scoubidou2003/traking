import { IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@/server/openapi/decorators';

/** Body of POST /shipments/:id/unassign (declared in the backend's controller). */
export class UnassignShipmentDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}
