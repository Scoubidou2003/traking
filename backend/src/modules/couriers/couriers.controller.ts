import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiAuthErrors } from '../../common/decorators/api-responses.decorator';
import { RequestUser } from '../../common/authz/types';
import { LogisticsPermission as P } from '../../common/authz/logistics-rbac';
import { CouriersService } from './couriers.service';
import { CreateCourierDto, UpdateCourierDto } from './dto/couriers.dto';

@ApiTags('Couriers')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller('couriers')
export class CouriersController {
  constructor(private readonly service: CouriersService) {}

  // `me` routes are declared first so "me" is never parsed as an :id.

  @RequirePermissions(P.COURIER_SELF)
  @Get('me')
  @ApiOperation({ summary: 'Courier app: my profile and the proof rules of my company' })
  me(@CurrentUser() user: RequestUser) {
    return this.service.me(user);
  }

  @RequirePermissions(P.COURIER_SELF)
  @Get('me/missions')
  @ApiOperation({ summary: 'Courier app: parcels currently assigned to me' })
  missions(@CurrentUser() user: RequestUser) {
    return this.service.missions(user);
  }

  @RequirePermissions(P.COURIER_SELF)
  @Get('me/missions/:shipmentId')
  mission(
    @Param('shipmentId', ParseUUIDPipe) shipmentId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.mission(shipmentId, user);
  }

  @RequirePermissions(P.COURIER_SELF)
  @Get('me/tours')
  @ApiOperation({ summary: 'Courier app: my open tours and those closed in the last 7 days' })
  tours(@CurrentUser() user: RequestUser) {
    return this.service.tours(user);
  }

  @RequirePermissions(P.COURIER_SELF)
  @Get('me/history')
  @ApiOperation({ summary: 'Courier app: my delivery outcomes over the last 30 days' })
  history(@CurrentUser() user: RequestUser) {
    return this.service.history(user);
  }

  @RequirePermissions(P.COURIERS_READ)
  @Get()
  @ApiOperation({ summary: 'List couriers with their current tour and open missions' })
  list(@CurrentUser() user: RequestUser) {
    return this.service.list(user);
  }

  @RequirePermissions(P.COURIERS_READ)
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.service.findOne(id, user);
  }

  @RequirePermissions(P.COURIERS_MANAGE)
  @Post()
  @ApiOperation({
    summary: 'Create a courier account',
    description: 'Returns a one-time temporary password the courier changes at first sign-in.',
  })
  create(@Body() dto: CreateCourierDto, @CurrentUser() user: RequestUser) {
    return this.service.create(dto, user);
  }

  @RequirePermissions(P.COURIERS_MANAGE)
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCourierDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.update(id, dto, user);
  }
}
