import { Injectable } from '@/server/core/nest';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@/server/openapi/decorators';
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
import { PrismaService } from '@/server/db/prisma';
import { AuditService } from '@/server/modules/audit/audit.service';
import { RequestUser } from '@/server/common/authz/types';
import { requireTenantId } from '@/server/common/authz/tenant-context';
import { NotFoundException } from '@/server/http/exceptions';
import { PaginationDto } from '@/server/common/dto/pagination.dto';
import { clampPagination } from '@/server/common/utils/pagination.util';
import { stampCreate, stampUpdate } from '@/server/common/utils/actor-stamp.util';
import { t } from '@/server/i18n/translate';
import {
  RecipientInputDto,
  UpdateRecipientDto,
} from '@/server/modules/shipments/dto/shipments.dto';
import { IsCountryCode } from '@/server/modules/countries/countries';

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
    private readonly audit: AuditService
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
