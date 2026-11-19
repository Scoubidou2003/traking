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
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiAuthErrors } from '../../common/decorators/api-responses.decorator';
import { RequestUser } from '../../common/authz/types';
import { LogisticsPermission as P } from '../../common/authz/logistics-rbac';
import { ToursService } from './tours.service';
import { AddStopsDto, CreateTourDto, ListToursQueryDto, ReorderStopsDto } from './dto/tours.dto';

@ApiTags('Tours')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller()
export class ToursController {
  constructor(private readonly service: ToursService) {}

  // --- Dispatcher -------------------------------------------------------------

  @RequirePermissions(P.TOURS_READ)
  @Get('tours')
  list(@Query() query: ListToursQueryDto, @CurrentUser() user: RequestUser) {
    return this.service.list(query, user);
  }

  @RequirePermissions(P.TOURS_READ)
  @Get('tours/:id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.service.findOne(id, user);
  }

  @RequirePermissions(P.TOURS_MANAGE)
  @Post('tours')
  @ApiOperation({ summary: 'Plan a tour for a courier, optionally with its shipments' })
  create(@Body() dto: CreateTourDto, @CurrentUser() user: RequestUser) {
    return this.service.create(dto, user);
  }

  @RequirePermissions(P.TOURS_MANAGE)
  @Post('tours/:id/assignments')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Add shipments to the tour (assigns them to its courier)' })
  addStops(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddStopsDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.addStops(id, dto, user);
  }

  @RequirePermissions(P.TOURS_MANAGE)
  @Delete('tours/:id/assignments/:shipmentId')
  @ApiOperation({ summary: 'Remove a shipment from the tour (it returns to the hub)' })
  removeStop(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('shipmentId', ParseUUIDPipe) shipmentId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.removeStop(id, shipmentId, user);
  }

  @RequirePermissions(P.TOURS_MANAGE)
  @Post('tours/:id/reorder')
  @HttpCode(HttpStatus.OK)
  reorder(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReorderStopsDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.reorder(id, dto, user);
  }

  @RequirePermissions(P.TOURS_MANAGE)
  @Post('tours/:id/ready')
  @HttpCode(HttpStatus.OK)
  ready(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.service.markReady(id, user);
  }

  @RequirePermissions(P.TOURS_MANAGE)
  @Post('tours/:id/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.service.cancel(id, user);
  }

  // --- Courier (own tours only — checked in the service) -----------------------

  @RequirePermissions(P.COURIER_SELF)
  @Get('couriers/me/tours/:id')
  courierTour(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.service.courierTour(id, user);
  }

  @RequirePermissions(P.COURIER_SELF)
  @Post('tours/:id/start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Courier: start my tour (parcels go out for delivery, GPS allowed)' })
  start(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.service.start(id, user);
  }

  @RequirePermissions(P.COURIER_SELF)
  @Post('tours/:id/stop')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Courier: pause my tour (GPS tracking stops)' })
  pause(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.service.pause(id, user);
  }

  @RequirePermissions(P.COURIER_SELF)
  @Post('tours/:id/resume')
  @HttpCode(HttpStatus.OK)
  resume(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.service.resume(id, user);
  }

  @RequirePermissions(P.COURIER_SELF)
  @Post('tours/:id/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Courier: finish my tour (refused while a parcel is still out)' })
  complete(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.service.complete(id, user);
  }
}
