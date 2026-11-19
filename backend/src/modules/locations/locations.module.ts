import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiAuthErrors } from '../../common/decorators/api-responses.decorator';
import { RequestUser } from '../../common/authz/types';
import { LogisticsPermission as P } from '../../common/authz/logistics-rbac';
import { LoggerService } from '../../common/logging/logger.service';
import { ShipmentsModule } from '../shipments/shipments.module';
import { Type } from 'class-transformer';
import { IsNumber, Max, Min } from 'class-validator';
import { NoAudit } from '../audit/decorators/audit.decorator';
import { RoutingService } from './routing.service';
import { TrailService } from './trail.service';
import {
  LocationsService,
  ReportLocationDto,
  SimulatePositionDto,
  TourTrackingDto,
} from './locations.service';

class SimulatorRouteQueryDto {
  @ApiProperty() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) fromLat: number;
  @ApiProperty() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) fromLng: number;
  @ApiProperty() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) toLat: number;
  @ApiProperty() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) toLng: number;
}

@ApiTags('Locations')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller()
export class LocationsController {
  constructor(
    private readonly service: LocationsService,
    private readonly routing: RoutingService,
  ) {}

  @RequirePermissions(P.COURIER_SELF)
  // ~1 post per 10 s is expected; the margin absorbs offline-queue flushes.
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('couriers/me/location')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Courier: post GPS fixes for my tour in progress (batch allowed)' })
  report(@Body() dto: ReportLocationDto, @CurrentUser() user: RequestUser) {
    return this.service.report(dto, user);
  }

  @RequirePermissions(P.COURIER_SELF)
  @Post('couriers/me/location/stop')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Courier: stop sharing my position for this tour' })
  stop(@Body() dto: TourTrackingDto, @CurrentUser() user: RequestUser) {
    return this.service.setTracking(dto, user, false);
  }

  @RequirePermissions(P.COURIER_SELF)
  @Post('couriers/me/location/start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Courier: share my position again (tour must be in progress)' })
  start(@Body() dto: TourTrackingDto, @CurrentUser() user: RequestUser) {
    return this.service.setTracking(dto, user, true);
  }

  @RequirePermissions(P.LOCATIONS_READ)
  @Get('locations/live')
  @ApiOperation({ summary: 'Live map: couriers on tour and their last known position' })
  live(@CurrentUser() user: RequestUser) {
    return this.service.live(user);
  }

  @RequirePermissions(P.TOURS_MANAGE)
  @Get('locations/simulator')
  @ApiOperation({ summary: 'Is the GPS simulator available in this environment?' })
  simulatorStatus() {
    return { enabled: this.service.simulatorEnabled };
  }

  @RequirePermissions(P.TOURS_MANAGE)
  // The driving panel posts every ~2 s. Sessions are audited by the service.
  @NoAudit()
  @Throttle({ default: { limit: 90, ttl: 60_000 } })
  @Post('tours/:id/simulator/position')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'GPS simulator: move the courier of a tour in progress (demo only)' })
  simulate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SimulatePositionDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.simulate(id, dto, user);
  }

  @RequirePermissions(P.TOURS_MANAGE)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get('locations/simulator/route')
  @ApiOperation({ summary: 'GPS simulator: road route between two points (OSRM)' })
  simulatorRoute(@Query() q: SimulatorRouteQueryDto) {
    this.service.assertSimulatorEnabled();
    return this.routing.route([
      [q.fromLat, q.fromLng],
      [q.toLat, q.toLng],
    ]);
  }

  @RequirePermissions(P.LOCATIONS_HISTORY)
  @Get('tours/:id/trace')
  @ApiOperation({ summary: 'GPS trace of a tour (audited)' })
  trace(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.service.tourTrace(id, user);
  }
}

@Module({
  imports: [ShipmentsModule],
  controllers: [LocationsController],
  providers: [LocationsService, RoutingService, TrailService, LoggerService],
  exports: [LocationsService, RoutingService, TrailService],
})
export class LocationsModule {}
