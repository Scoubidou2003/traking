import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  ApiAuthErrors,
  ApiNotFound,
  ApiValidationError,
} from '../../common/decorators/api-responses.decorator';
import { RequestUser } from '../../common/authz/types';
import { LogisticsPermission as P } from '../../common/authz/logistics-rbac';
import { ShipmentsService } from './shipments.service';
import {
  AssignShipmentDto,
  CancelShipmentDto,
  CorrectShipmentDto,
  CreateShipmentDto,
  ListShipmentsQueryDto,
  TransitionShipmentDto,
  UpdateShipmentDto,
} from './dto/shipments.dto';

class UnassignShipmentDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

/**
 * Organization-side shipment management. Every route is confined to the
 * caller's tenant inside the service (requireTenantId) — ids from another
 * tenant answer 404, never 403, so their existence does not leak.
 */
@ApiTags('Shipments')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller('shipments')
export class ShipmentsController {
  constructor(private readonly service: ShipmentsService) {}

  @RequirePermissions(P.SHIPMENTS_CREATE)
  @Post()
  @ApiOperation({ summary: 'Create a shipment (generates its tracking number)' })
  @ApiValidationError()
  create(@Body() dto: CreateShipmentDto, @CurrentUser() user: RequestUser) {
    return this.service.create(dto, user);
  }

  @RequirePermissions(P.SHIPMENTS_READ)
  @Get()
  @ApiOperation({ summary: 'List shipments (server-side filters and pagination)' })
  list(@Query() query: ListShipmentsQueryDto, @CurrentUser() user: RequestUser) {
    return this.service.list(query, user);
  }

  @RequirePermissions(P.SHIPMENTS_EXPORT)
  @Get('export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="shipments.csv"')
  @Header('Cache-Control', 'no-store')
  @ApiProduces('text/csv')
  @ApiOperation({ summary: 'Export the filtered shipments as CSV (max 10 000 rows, audited)' })
  export(@Query() query: ListShipmentsQueryDto, @CurrentUser() user: RequestUser) {
    return this.service.exportCsv(query, user);
  }

  @RequirePermissions(P.SHIPMENTS_READ)
  @Get('by-tracking/:trackingNumber')
  @ApiOperation({ summary: 'Find one of your shipments by tracking number' })
  @ApiNotFound('shipment')
  byTracking(@Param('trackingNumber') trackingNumber: string, @CurrentUser() user: RequestUser) {
    return this.service.findByTrackingNumber(trackingNumber, user);
  }

  @RequirePermissions(P.SHIPMENTS_READ)
  @Get(':id')
  @ApiOperation({ summary: 'Shipment detail with its full history' })
  @ApiNotFound('shipment')
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.service.findOne(id, user);
  }

  @RequirePermissions(P.SHIPMENTS_READ)
  @Get(':id/events')
  @ApiOperation({ summary: 'Chronological history of a shipment' })
  events(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.service.events(id, user);
  }

  @RequirePermissions(P.SHIPMENTS_READ)
  @Get(':id/qr.svg')
  @Header('Content-Type', 'image/svg+xml')
  @Header('Cache-Control', 'private, max-age=3600')
  @ApiProduces('image/svg+xml')
  @ApiOperation({ summary: 'QR code for the label (encodes the public tracking URL only)' })
  qr(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.service.qrSvg(id, user);
  }

  @RequirePermissions(P.SHIPMENTS_UPDATE)
  @Patch(':id')
  @ApiOperation({ summary: 'Edit shipment details (closed shipments are read-only)' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateShipmentDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.update(id, dto, user);
  }

  @RequirePermissions(P.SHIPMENTS_TRANSITION)
  @Post(':id/transitions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Record an operational status change (validated by the state machine)' })
  transition(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransitionShipmentDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.transition(id, dto, user);
  }

  @RequirePermissions(P.SHIPMENTS_ASSIGN)
  @Post(':id/assign')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Assign to a courier (and optionally a tour)' })
  assign(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignShipmentDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.assign(id, dto, user);
  }

  @RequirePermissions(P.SHIPMENTS_ASSIGN)
  @Post(':id/unassign')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Take the parcel back from its courier (returns to the hub)' })
  unassign(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UnassignShipmentDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.unassign(id, dto.reason, user);
  }

  @RequirePermissions(P.SHIPMENTS_CANCEL)
  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a shipment (reason required)' })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelShipmentDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.cancel(id, dto, user);
  }

  @RequirePermissions(P.SHIPMENTS_CORRECT)
  @Post(':id/corrections')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Audited correction of the history / status (admins only)' })
  correct(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CorrectShipmentDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.correct(id, dto, user);
  }
}
