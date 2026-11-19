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
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProduces,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { ContactKind, RequestStatus } from '@prisma/client';
import { Public } from '../../common/decorators/public.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiAuthErrors } from '../../common/decorators/api-responses.decorator';
import { RequestUser } from '../../common/authz/types';
import { LogisticsPermission as P } from '../../common/authz/logistics-rbac';
import { PublicServicesService } from './public-services.service';
import { CustomerSpaceService } from './customer-space.service';
import { RequestsService } from './requests.service';
import {
  ContactDto,
  CreateBookingDto,
  DeliveryRequestDto,
  PointsQueryDto,
  QuoteQueryDto,
  RecipientVerifyDto,
} from './dto/public-services.dto';

class TokenQueryDto {
  @IsString()
  @MaxLength(400)
  token: string;
}

class OptionalTokenQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(400)
  token?: string;
}

class HandleRequestDto {
  @IsEnum(RequestStatus) status: RequestStatus;
}

class InboxQueryDto {
  @ApiPropertyOptional({ enum: RequestStatus })
  @IsOptional()
  @IsEnum(RequestStatus)
  status?: RequestStatus;
  @ApiPropertyOptional({ enum: ContactKind }) @IsOptional() @IsEnum(ContactKind) kind?: ContactKind;
}

class CarrierPointsQueryDto extends PointsQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsString() carrierId?: string;
}

/** Services of the public site (no sign-in). */
@ApiTags('Public services')
@Controller('public')
export class PublicServicesController {
  constructor(private readonly service: PublicServicesService) {}

  @Public()
  @Get('carriers')
  @ApiOperation({ summary: 'Carriers accepting online bookings' })
  carriers() {
    return this.service.carriers();
  }

  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get('quote')
  @ApiOperation({ summary: 'Price quote for a parcel, per carrier and service' })
  quote(@Query() q: QuoteQueryDto) {
    return this.service.quote(q);
  }

  @Public()
  @Get('points')
  @ApiOperation({ summary: 'Drop-off / collection points of the carriers' })
  points(@Query() q: CarrierPointsQueryDto) {
    return this.service.points(q, q.carrierId);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('contact')
  @ApiOperation({ summary: 'Contact form: support, business account request, parcel claim' })
  contact(@Body() dto: ContactDto) {
    return this.service.contact(dto);
  }
}

/** "Manage my delivery" for recipients (proof of identity, then requests). */
@ApiTags('Public services')
@Controller('tracking/:trackingNumber/recipient')
export class RecipientSpaceController {
  constructor(private readonly service: PublicServicesService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Prove you are the recipient (postal code or last 4 phone digits)' })
  verify(@Param('trackingNumber') n: string, @Body() dto: RecipientVerifyDto) {
    return this.service.verifyRecipient(n.slice(0, 40), dto.code);
  }

  @Public()
  @Get('options')
  @Header('Cache-Control', 'no-store')
  options(@Param('trackingNumber') n: string, @Query() q: TokenQueryDto) {
    return this.service.recipientOptions(n.slice(0, 40), q.token);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get('live')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Live delivery view (journey, courier position, trail). Open with the tracking number, ' +
      'unless the carrier requires the recipient check (token).',
  })
  live(@Param('trackingNumber') n: string, @Query() q: OptionalTokenQueryDto) {
    return this.service.liveDelivery(n.slice(0, 40), q.token);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('requests')
  @ApiOperation({ summary: 'Reschedule, hold at an agency or leave instructions' })
  request(@Param('trackingNumber') n: string, @Body() dto: DeliveryRequestDto) {
    return this.service.createDeliveryRequest(n.slice(0, 40), dto);
  }
}

/** Self-registered customer space. */
@ApiTags('Customer space')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller('me')
export class CustomerSpaceController {
  constructor(private readonly service: CustomerSpaceService) {}

  @RequirePermissions(P.CUSTOMER_SELF)
  @Get('shipments')
  @ApiOperation({ summary: 'My parcels (online bookings) across carriers' })
  list(@CurrentUser() user: RequestUser) {
    return this.service.listMine(user);
  }

  @RequirePermissions(P.CUSTOMER_SELF)
  @Get('shipments/:id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.service.findMine(id, user);
  }

  @RequirePermissions(P.CUSTOMER_SELF)
  @Get('shipments/:id/qr.svg')
  @Header('Content-Type', 'image/svg+xml')
  @ApiProduces('image/svg+xml')
  qr(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.service.qrSvg(id, user);
  }

  @RequirePermissions(P.CUSTOMER_SELF)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('bookings')
  @ApiOperation({ summary: 'Book a shipment with a carrier (price from its online tariff)' })
  book(@Body() dto: CreateBookingDto, @CurrentUser() user: RequestUser) {
    return this.service.book(dto, user);
  }

  @RequirePermissions(P.CUSTOMER_SELF)
  @Post('shipments/:id/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.service.cancelMine(id, user);
  }
}

/** Company inbox + platform inbox. */
@ApiTags('Requests')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller()
export class RequestsController {
  constructor(private readonly service: RequestsService) {}

  @RequirePermissions(P.REQUESTS_MANAGE)
  @Get('requests')
  @ApiOperation({ summary: 'Recipient requests and messages about your parcels' })
  inbox(@Query() q: InboxQueryDto, @CurrentUser() user: RequestUser) {
    return this.service.organizationInbox(user, q.status);
  }

  @RequirePermissions(P.REQUESTS_MANAGE)
  @Patch('requests/delivery/:id')
  handleDelivery(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: HandleRequestDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.handleDelivery(id, dto.status, user);
  }

  @RequirePermissions(P.REQUESTS_MANAGE)
  @Patch('requests/messages/:id')
  handleMessage(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: HandleRequestDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.handleMessage(id, dto.status, user);
  }

  @RequirePermissions('tenants:read')
  @Get('platform/requests')
  @ApiOperation({ summary: 'Platform inbox: support questions and business account requests' })
  platformInbox(@Query() q: InboxQueryDto) {
    return this.service.platformInbox(q.status, q.kind);
  }

  @RequirePermissions('tenants:manage')
  @Patch('platform/requests/:id')
  handlePlatform(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: HandleRequestDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.handleMessage(id, dto.status, user);
  }
}
