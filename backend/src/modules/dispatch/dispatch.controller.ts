import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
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
import { I18nContext } from 'nestjs-i18n';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiAuthErrors } from '../../common/decorators/api-responses.decorator';
import { RequestUser } from '../../common/authz/types';
import { requireTenantId } from '../../common/authz/tenant-context';
import { LogisticsPermission as P } from '../../common/authz/logistics-rbac';
import { NoAudit } from '../audit/decorators/audit.decorator';
import { DispatchService } from './dispatch.service';
import { GeocodingService } from './geocoding.service';
import { RecipientLocatorService } from './recipient-locator.service';

class AssignDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  shipmentIds: string[];

  @ApiProperty({ format: 'uuid' }) @IsUUID() courierId: string;
}

class UnassignDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() shipmentId: string;
}

class PlaceDto {
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number;
}

class DemoDto {
  @ApiPropertyOptional({ example: 40 })
  @IsOptional()
  @IsNumber()
  @Min(10)
  @Max(110)
  speedKmh?: number;
}

class GeoSearchQueryDto {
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

class GeoReverseQueryDto {
  @ApiProperty() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat: number;
  @ApiProperty() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng: number;
}

const lang = () => I18nContext.current()?.lang ?? 'fr';

@ApiTags('Dispatch')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller()
export class DispatchController {
  constructor(
    private readonly dispatch: DispatchService,
    private readonly geo: GeocodingService,
    private readonly locator: RecipientLocatorService,
  ) {}

  @RequirePermissions(P.TOURS_READ, P.SHIPMENTS_READ)
  @Get('dispatch/board')
  @ApiOperation({ summary: 'Dispatch board: parcels to give out, couriers, tours and vehicles' })
  board(@CurrentUser() user: RequestUser) {
    return this.dispatch.board(user);
  }

  @RequirePermissions(P.TOURS_MANAGE)
  @Post('dispatch/assign')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Give parcels to a courier (today's tour is created if needed)" })
  assign(@Body() dto: AssignDto, @CurrentUser() user: RequestUser) {
    return this.dispatch.assign(dto.shipmentIds, dto.courierId, user);
  }

  @RequirePermissions(P.TOURS_MANAGE)
  @Post('dispatch/unassign')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Take a parcel back from its tour' })
  unassign(@Body() dto: UnassignDto, @CurrentUser() user: RequestUser) {
    return this.dispatch.unassign(dto.shipmentId, user);
  }

  @RequirePermissions(P.TOURS_MANAGE)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('dispatch/parcels/:id/locate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Put a parcel on the map: given point (pin dropped), or geocode its address again',
  })
  locate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PlaceDto,
    @CurrentUser() user: RequestUser,
  ) {
    const at =
      dto.latitude != null && dto.longitude != null
        ? { latitude: dto.latitude, longitude: dto.longitude }
        : undefined;
    return this.locator.place(requireTenantId(user), id, at);
  }

  @RequirePermissions(P.TOURS_READ)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get('dispatch/tours/:id/route')
  @ApiOperation({ summary: 'Road route of a tour through its pending stops (OSRM)' })
  route(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.dispatch.route(id, user);
  }

  @RequirePermissions(P.TOURS_MANAGE)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('dispatch/tours/:id/optimize')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reorder pending stops into the shortest road trip' })
  optimize(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.dispatch.optimize(id, user);
  }

  @RequirePermissions(P.TOURS_MANAGE)
  @Post('dispatch/tours/:id/send')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Send the tour to the courier's app (marks it ready)" })
  send(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.dispatch.send(id, user);
  }

  @RequirePermissions(P.TOURS_MANAGE)
  @Post('dispatch/tours/:id/demo')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'DEMO: start the tour and drive it automatically (GPS simulator)' })
  demo(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DemoDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.dispatch.demo(id, dto.speedKmh ?? 40, user);
  }

  @RequirePermissions(P.TOURS_MANAGE)
  @Delete('dispatch/tours/:id/demo')
  @ApiOperation({ summary: 'DEMO: stop the automatic drive' })
  stopDemo(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.dispatch.stopDemo(id, user);
  }

  @RequirePermissions(P.SHIPMENTS_CREATE)
  @NoAudit()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get('geo/search')
  @ApiOperation({ summary: 'Address suggestions (OpenStreetMap / Photon)' })
  search(@Query() q: GeoSearchQueryDto) {
    const near = q.lat != null && q.lng != null ? { lat: q.lat, lng: q.lng } : undefined;
    return this.geo.search(q.q, lang(), near);
  }

  @RequirePermissions(P.SHIPMENTS_CREATE)
  @NoAudit()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get('geo/reverse')
  @ApiOperation({ summary: 'Address at a point (OpenStreetMap / Photon)' })
  reverse(@Query() q: GeoReverseQueryDto) {
    return this.geo.reverse(q.lat, q.lng, lang());
  }
}
