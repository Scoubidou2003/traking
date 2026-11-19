import { Injectable } from '@/server/core/nest';
import { Prisma, ShipmentStatus, TourStatus } from '@prisma/client';
import { PrismaService } from '@/server/db/prisma';
import { AuditService } from '@/server/modules/audit/audit.service';
import { RequestUser } from '@/server/common/authz/types';
import { requireTenantId } from '@/server/common/authz/tenant-context';
import { LogisticsRole } from '@/server/common/authz/logistics-rbac';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@/server/http/exceptions';
import { clampPagination } from '@/server/common/utils/pagination.util';
import { stampCreate, stampUpdate } from '@/server/common/utils/actor-stamp.util';
import { t } from '@/server/i18n/translate';
import { MembersService } from '@/server/modules/organizations/members.service';
import { resolveOrganizationSettings } from '@/server/modules/organizations/organization-settings';
import {
  CreateOrganizationDto,
  ListOrganizationsQueryDto,
  OrganizationFieldsDto,
  SetOrganizationStatusDto,
  UpdateCurrentOrganizationDto,
} from '@/server/modules/organizations/dto/organizations.dto';

const PUBLIC_FIELDS = {
  id: true,
  name: true,
  slug: true,
  isActive: true,
  countryCode: true,
  timezone: true,
  defaultLocale: true,
  defaultCurrency: true,
  settings: true,
  suspendedAt: true,
  suspendedReason: true,
  createdAt: true,
} satisfies Prisma.TenantSelect;

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly members: MembersService,
    private readonly audit: AuditService
  ) {}

  // --- Organization side ------------------------------------------------------

  async current(user: RequestUser) {
    const tenant = await this.prisma.tenant.findFirst({
      where: { id: requireTenantId(user), deletedAt: null },
      select: PUBLIC_FIELDS,
    });
    if (!tenant) throw new NotFoundException(t('common.tenants.notFound', 'Tenant not found'));
    return { ...tenant, settings: resolveOrganizationSettings(tenant.settings) };
  }

  async updateCurrent(dto: UpdateCurrentOrganizationDto, user: RequestUser) {
    const current = await this.current(user);
    const { settings, ...fields } = dto;
    const merged = settings
      ? {
          ...current.settings,
          ...settings,
          notifications: { ...current.settings.notifications, ...settings.notifications },
          publicBooking: { ...current.settings.publicBooking, ...settings.publicBooking },
        }
      : undefined;
    await this.prisma.tenant.update({
      where: { id: current.id },
      data: {
        ...fields,
        ...(merged && { settings: merged as unknown as Prisma.InputJsonValue }),
        ...stampUpdate(user.id),
      },
    });
    return this.current(user);
  }

  // --- Platform side (SYSTEM_ADMIN) ---------------------------------------------

  async list(query: ListOrganizationsQueryDto) {
    const { page, limit, skip } = clampPagination(query.page, query.limit);
    const s = query.search?.trim();
    const where: Prisma.TenantWhereInput = {
      deletedAt: null,
      ...(s && {
        OR: [
          { name: { contains: s, mode: 'insensitive' } },
          { slug: { contains: s.toLowerCase() } },
        ],
      }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.tenant.findMany({
        where,
        select: { ...PUBLIC_FIELDS, _count: { select: { users: true, shipments: true } } },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.tenant.count({ where }),
    ]);
    return { data, total, page, limit };
  }

  /** Aggregates only — the platform console never reads a company's parcels. */
  async findOne(id: string) {
    const tenant = await this.prisma.tenant.findFirst({
      where: { id, deletedAt: null },
      select: PUBLIC_FIELDS,
    });
    if (!tenant) throw new NotFoundException(t('common.tenants.notFound', 'Tenant not found'));
    const [users, couriers, shipments, activeTours, owners] = await Promise.all([
      this.prisma.user.count({ where: { tenantId: id, deletedAt: null } }),
      this.prisma.courierProfile.count({ where: { tenantId: id, isActive: true } }),
      this.prisma.shipment.groupBy({
        by: ['status'],
        where: { tenantId: id },
        _count: { _all: true },
      }),
      this.prisma.tour.count({ where: { tenantId: id, status: TourStatus.IN_PROGRESS } }),
      this.prisma.user.findMany({
        where: {
          tenantId: id,
          userRoles: { some: { role: { name: LogisticsRole.ORGANIZATION_OWNER } } },
        },
        select: { id: true, email: true, isActive: true, lastLoginAt: true },
      }),
    ]);
    return {
      ...tenant,
      settings: resolveOrganizationSettings(tenant.settings),
      stats: {
        users,
        couriers,
        activeTours,
        shipmentsByStatus: Object.fromEntries(
          shipments.map(g => [g.status, g._count._all])
        ) as Partial<Record<ShipmentStatus, number>>,
      },
      owners,
    };
  }

  async create(dto: CreateOrganizationDto, actor: RequestUser) {
    await this.assertSlugFree(dto.slug);
    return this.prisma.$transaction(async tx => {
      const tenant = await this.createTenant(dto, actor.id, tx);
      const owner = await this.members.createMember(
        {
          tenantId: tenant.id,
          email: dto.owner.email,
          firstName: dto.owner.firstName,
          lastName: dto.owner.lastName,
          role: LogisticsRole.ORGANIZATION_OWNER,
          actorRank: actor.rank,
          actorId: actor.id,
        },
        tx
      );
      return { organization: tenant, owner };
    });
  }

  async assertSlugFree(slug: string): Promise<void> {
    const taken = await this.prisma.tenant.findUnique({ where: { slug }, select: { id: true } });
    if (taken)
      throw new ConflictException(
        t('common.tenants.slugExists', 'A tenant with this slug already exists')
      );
  }

  /** The organization row alone (its owner is attached by the caller, same transaction). */
  createTenant(dto: OrganizationFieldsDto, actorId: string, tx: Prisma.TransactionClient) {
    return tx.tenant.create({
      data: {
        name: dto.name,
        slug: dto.slug,
        countryCode: dto.countryCode,
        timezone: dto.timezone,
        defaultLocale: dto.defaultLocale,
        defaultCurrency: dto.defaultCurrency,
        ...stampCreate(actorId),
      },
      select: PUBLIC_FIELDS,
    });
  }

  /**
   * Suspension blocks every member immediately: sessions are revoked and
   * AuthSupportService refuses tokens of users whose tenant is inactive. No
   * data is deleted; reactivation restores access.
   */
  async setStatus(id: string, dto: SetOrganizationStatusDto, actor: RequestUser) {
    await this.findOne(id);
    if (!dto.active && !dto.reason?.trim()) {
      throw new BadRequestException(
        t('logistics.organizations.reasonRequired', 'A reason is required to suspend')
      );
    }
    await this.prisma.$transaction([
      this.prisma.tenant.update({
        where: { id },
        data: {
          isActive: dto.active,
          suspendedAt: dto.active ? null : new Date(),
          suspendedReason: dto.active ? null : dto.reason,
          ...stampUpdate(actor.id),
        },
      }),
      ...(dto.active
        ? []
        : [
            this.prisma.refreshToken.updateMany({
              where: { revokedAt: null, user: { tenantId: id } },
              data: { revokedAt: new Date() },
            }),
          ]),
    ]);
    void this.audit.log({
      action: dto.active ? 'ORGANIZATION_REACTIVATED' : 'ORGANIZATION_SUSPENDED',
      actorUserId: actor.id,
      actorEmail: actor.email,
      tenantId: id,
      resource: 'organizations',
      resourceId: id,
      metadata: { reason: dto.reason ?? null },
    });
    return this.findOne(id);
  }

  async platformStats() {
    const [organizations, activeOrganizations, users, shipments, delivered, activeTours] =
      await Promise.all([
        this.prisma.tenant.count({ where: { deletedAt: null } }),
        this.prisma.tenant.count({ where: { deletedAt: null, isActive: true } }),
        this.prisma.user.count({ where: { deletedAt: null, type: 'MEMBER' } }),
        this.prisma.shipment.count(),
        this.prisma.shipment.count({ where: { status: ShipmentStatus.DELIVERED } }),
        this.prisma.tour.count({ where: { status: TourStatus.IN_PROGRESS } }),
      ]);
    return { organizations, activeOrganizations, users, shipments, delivered, activeTours };
  }
}
