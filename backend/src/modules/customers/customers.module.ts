import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
  PartialType,
} from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiAuthErrors } from '../../common/decorators/api-responses.decorator';
import { RequestUser } from '../../common/authz/types';
import { requireTenantId } from '../../common/authz/tenant-context';
import { LogisticsPermission as P } from '../../common/authz/logistics-rbac';
import { NotFoundException } from '../../common/exceptions/custom-exceptions';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { clampPagination } from '../../common/utils/pagination.util';
import { stampCreate, stampUpdate } from '../../common/utils/actor-stamp.util';
import { t } from '../../common/i18n/translate.util';
import { RecipientInputDto, UpdateRecipientDto } from '../shipments/dto/shipments.dto';
import { IsCountryCode } from '../countries/countries';

const PHONE = /^\+[1-9]\d{5,14}$/;

export class CreateCustomerDto {
  @ApiProperty({ example: 'Jean Dupont' }) @IsString() @IsNotEmpty() @MaxLength(120) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(160) companyName?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(160) email?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(PHONE) phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) addressLine1?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) addressLine2?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) city?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) postalCode?: string;
  @ApiProperty({ example: 'FR' }) @IsCountryCode() countryCode: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) reference?: string;
}

export class UpdateCustomerDto extends PartialType(CreateCustomerDto) {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}

export class SearchQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) search?: string;
}

/** Shippers (customers) and consignees (recipients) of an organization. */
@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listCustomers(query: SearchQueryDto, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const { page, limit, skip } = clampPagination(query.page, query.limit);
    const s = query.search?.trim();
    const where: Prisma.CustomerWhereInput = {
      tenantId,
      ...(s && {
        OR: [
          { name: { contains: s, mode: 'insensitive' } },
          { companyName: { contains: s, mode: 'insensitive' } },
          { reference: { contains: s, mode: 'insensitive' } },
          { email: { contains: s, mode: 'insensitive' } },
        ],
      }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({ where, orderBy: { name: 'asc' }, skip, take: limit }),
      this.prisma.customer.count({ where }),
    ]);
    return { data, total, page, limit };
  }

  async findCustomer(id: string, user: RequestUser) {
    const c = await this.prisma.customer.findFirst({
      where: { id, tenantId: requireTenantId(user) },
    });
    if (!c) throw new NotFoundException(t('logistics.customers.notFound', 'Customer not found'));
    return c;
  }

  createCustomer(dto: CreateCustomerDto, user: RequestUser) {
    return this.prisma.customer.create({
      data: { ...dto, tenantId: requireTenantId(user), ...stampCreate(user.id) },
    });
  }

  async updateCustomer(id: string, dto: UpdateCustomerDto, user: RequestUser) {
    await this.findCustomer(id, user);
    return this.prisma.customer.update({
      where: { id },
      data: { ...dto, ...stampUpdate(user.id) },
    });
  }

  async listRecipients(query: SearchQueryDto, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const { page, limit, skip } = clampPagination(query.page, query.limit);
    const s = query.search?.trim();
    const where: Prisma.RecipientWhereInput = {
      tenantId,
      anonymizedAt: null,
      ...(s && {
        OR: [
          { name: { contains: s, mode: 'insensitive' } },
          { phone: { contains: s.replace(/\s+/g, '') } },
          { city: { contains: s, mode: 'insensitive' } },
        ],
      }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.recipient.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip,
        take: limit,
        include: { _count: { select: { shipments: true } } },
      }),
      this.prisma.recipient.count({ where }),
    ]);
    return { data, total, page, limit };
  }

  createRecipient(dto: RecipientInputDto, user: RequestUser) {
    return this.prisma.recipient.create({
      data: { ...dto, tenantId: requireTenantId(user), ...stampCreate(user.id) },
    });
  }

  async updateRecipient(id: string, dto: UpdateRecipientDto, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const r = await this.prisma.recipient.findFirst({
      where: { id, tenantId, anonymizedAt: null },
    });
    if (!r) throw new NotFoundException(t('logistics.recipients.notFound', 'Recipient not found'));
    return this.prisma.recipient.update({
      where: { id },
      data: { ...dto, ...stampUpdate(user.id) },
    });
  }

  /**
   * Erasure request (GDPR art. 17 or local equivalent): wipes the personal
   * fields but keeps the row, so shipments and their history stay consistent.
   * The city/country remain because they are part of the logistics record.
   */
  async anonymizeRecipient(id: string, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const r = await this.prisma.recipient.findFirst({
      where: { id, tenantId, anonymizedAt: null },
    });
    if (!r) throw new NotFoundException(t('logistics.recipients.notFound', 'Recipient not found'));
    await this.prisma.$transaction([
      this.prisma.recipient.update({
        where: { id },
        data: {
          name: 'Anonymized',
          phone: null,
          email: null,
          addressLine1: '-',
          addressLine2: null,
          postalCode: null,
          instructions: null,
          latitude: null,
          longitude: null,
          anonymizedAt: new Date(),
          ...stampUpdate(user.id),
        },
      }),
      this.prisma.notification.updateMany({
        where: { tenantId, shipment: { recipientId: id } },
        data: { destination: null, payload: Prisma.DbNull },
      }),
    ]);
    void this.audit.log({
      action: 'RECIPIENT_ANONYMIZED',
      actorUserId: user.id,
      actorEmail: user.email,
      resource: 'recipients',
      resourceId: id,
    });
  }
}

@ApiTags('Customers & recipients')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller()
export class CustomersController {
  constructor(private readonly service: CustomersService) {}

  @RequirePermissions(P.CUSTOMERS_READ)
  @Get('customers')
  @ApiOperation({ summary: 'List shippers' })
  listCustomers(@Query() q: SearchQueryDto, @CurrentUser() user: RequestUser) {
    return this.service.listCustomers(q, user);
  }

  @RequirePermissions(P.CUSTOMERS_READ)
  @Get('customers/:id')
  findCustomer(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.service.findCustomer(id, user);
  }

  @RequirePermissions(P.CUSTOMERS_MANAGE)
  @Post('customers')
  createCustomer(@Body() dto: CreateCustomerDto, @CurrentUser() user: RequestUser) {
    return this.service.createCustomer(dto, user);
  }

  @RequirePermissions(P.CUSTOMERS_MANAGE)
  @Patch('customers/:id')
  updateCustomer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCustomerDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.updateCustomer(id, dto, user);
  }

  @RequirePermissions(P.CUSTOMERS_READ)
  @Get('recipients')
  @ApiOperation({ summary: 'List recipients (personal data — customers:read only)' })
  listRecipients(@Query() q: SearchQueryDto, @CurrentUser() user: RequestUser) {
    return this.service.listRecipients(q, user);
  }

  @RequirePermissions(P.CUSTOMERS_MANAGE)
  @Post('recipients')
  createRecipient(@Body() dto: RecipientInputDto, @CurrentUser() user: RequestUser) {
    return this.service.createRecipient(dto, user);
  }

  @RequirePermissions(P.CUSTOMERS_MANAGE)
  @Patch('recipients/:id')
  updateRecipient(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRecipientDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.updateRecipient(id, dto, user);
  }

  @RequirePermissions(P.ORG_MANAGE)
  @Post('recipients/:id/anonymize')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Erase the personal data of a recipient (irreversible, audited)' })
  async anonymize(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    await this.service.anonymizeRecipient(id, user);
  }
}

@Module({
  controllers: [CustomersController],
  providers: [CustomersService],
})
export class CustomersModule {}
