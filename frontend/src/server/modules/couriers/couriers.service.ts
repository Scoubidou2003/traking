import { Injectable } from '@/server/core/nest';
import { ShipmentStatus, TourStatus, TourStopStatus } from '@prisma/client';
import { PrismaService } from '@/server/db/prisma';
import { RequestUser } from '@/server/common/authz/types';
import { requireTenantId } from '@/server/common/authz/tenant-context';
import { LogisticsRole } from '@/server/common/authz/logistics-rbac';
import { ForbiddenException, NotFoundException } from '@/server/http/exceptions';
import { stampUpdate } from '@/server/common/utils/actor-stamp.util';
import { t } from '@/server/i18n/translate';
import { MembersService } from '@/server/modules/organizations/members.service';
import { CourierContextService } from '@/server/modules/shipments/courier-context.service';
import { COURIER_STATUSES } from '@/server/modules/shipments/shipment-state-machine';
import { OPEN_TOUR_STATUSES } from '@/server/modules/shipments/assignment.service';
import { resolveOrganizationSettings } from '@/server/modules/organizations/organization-settings';
import { CreateCourierDto, UpdateCourierDto } from '@/server/modules/couriers/dto/couriers.dto';

const HISTORY_DAYS = 30;

/** What a courier needs to deliver — no more (no shipper data, no internal notes). */
const missionSelect = {
  id: true,
  trackingNumber: true,
  status: true,
  description: true,
  weightGrams: true,
  deliveryInstructions: true,
  estimatedDeliveryAt: true,
  failedAttempts: true,
  currentTourId: true,
  recipient: {
    select: {
      name: true,
      phone: true,
      addressLine1: true,
      addressLine2: true,
      city: true,
      postalCode: true,
      countryCode: true,
      instructions: true,
      latitude: true,
      longitude: true,
    },
  },
  stops: {
    where: { status: TourStopStatus.PENDING },
    select: { tourId: true, sequence: true },
  },
} as const;

@Injectable()
export class CouriersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly members: MembersService,
    private readonly courierContext: CourierContextService
  ) {}

  // --- Organization side --------------------------------------------------------

  async list(user: RequestUser) {
    const tenantId = requireTenantId(user);
    const couriers = await this.prisma.courierProfile.findMany({
      where: { tenantId },
      include: {
        user: {
          select: { email: true, isActive: true, lastLoginAt: true, mustChangePassword: true },
        },
        agency: { select: { id: true, code: true, name: true } },
        tours: {
          where: { status: { in: [TourStatus.IN_PROGRESS, TourStatus.PAUSED] } },
          select: { id: true, code: true, status: true },
          take: 1,
        },
        _count: { select: { shipments: { where: { status: { in: [...COURIER_STATUSES] } } } } },
      },
      orderBy: [{ isActive: 'desc' }, { displayName: 'asc' }],
    });
    return couriers.map(({ tours, _count, lastLatitude, lastLongitude, lastAccuracyM, ...c }) => ({
      ...c,
      activeTour: tours[0] ?? null,
      openMissions: _count.shipments,
      // Position is only meaningful (and only shown) while a tour is tracked.
      hasRecentPosition: !!(lastLatitude && lastLongitude && tours[0]),
      lastAccuracyM: tours[0] ? lastAccuracyM : null,
    }));
  }

  async findOne(id: string, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const courier = await this.prisma.courierProfile.findFirst({
      where: { id, tenantId },
      // The raw position is only exposed through the live map (tour in progress).
      omit: { lastLatitude: true, lastLongitude: true },
      include: {
        user: { select: { email: true, isActive: true, lastLoginAt: true } },
        agency: { select: { id: true, code: true, name: true } },
        tours: {
          orderBy: { plannedDate: 'desc' },
          take: 20,
          select: {
            id: true,
            code: true,
            status: true,
            plannedDate: true,
            startedAt: true,
            endedAt: true,
            _count: { select: { stops: true } },
          },
        },
      },
    });
    if (!courier)
      throw new NotFoundException(t('logistics.couriers.notFound', 'Courier not found'));
    const [delivered, failed] = await Promise.all([
      this.prisma.deliveryProof.count({ where: { courierId: id, outcome: 'DELIVERED' } }),
      this.prisma.deliveryProof.count({
        where: { courierId: id, outcome: { in: ['FAILED', 'ATTEMPTED'] } },
      }),
    ]);
    return { ...courier, stats: { delivered, failedOrAttempted: failed } };
  }

  async create(dto: CreateCourierDto, user: RequestUser) {
    const result = await this.members.createMember({
      tenantId: requireTenantId(user),
      email: dto.email,
      firstName: dto.firstName,
      lastName: dto.lastName,
      phone: dto.phone,
      role: LogisticsRole.COURIER,
      actorRank: user.rank,
      actorId: user.id,
      courier: { vehicleType: dto.vehicleType, agencyId: dto.agencyId },
    });
    const courier = await this.prisma.courierProfile.findUniqueOrThrow({
      where: { userId: result.userId },
    });
    return { courier, temporaryPassword: result.temporaryPassword };
  }

  async update(id: string, dto: UpdateCourierDto, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const courier = await this.prisma.courierProfile.findFirst({ where: { id, tenantId } });
    if (!courier)
      throw new NotFoundException(t('logistics.couriers.notFound', 'Courier not found'));
    if (dto.agencyId) {
      const agency = await this.prisma.agency.findFirst({
        where: { id: dto.agencyId, tenantId },
        select: { id: true },
      });
      if (!agency)
        throw new NotFoundException(t('logistics.agencies.notFound', 'Agency not found'));
    }
    if (dto.isActive !== undefined) {
      // Enabling/disabling the account through the courier card follows the
      // member rule: only someone strictly above every role of that person
      // (a courier later promoted keeps their card).
      const target = await this.prisma.user.findUnique({
        where: { id: courier.userId },
        select: { userRoles: { select: { role: { select: { rank: true } } } } },
      });
      const targetRank = Math.max(0, ...(target?.userRoles.map(r => r.role.rank) ?? []));
      if (courier.userId === user.id || targetRank >= user.rank) {
        throw new ForbiddenException(
          t(
            'common.users.insufficientRank',
            'You cannot manage a user with equal or higher privileges'
          )
        );
      }
    }
    await this.prisma.$transaction(async tx => {
      await tx.courierProfile.update({ where: { id }, data: { ...dto, ...stampUpdate(user.id) } });
      if (dto.isActive !== undefined) {
        await tx.user.update({ where: { id: courier.userId }, data: { isActive: dto.isActive } });
        if (!dto.isActive) {
          await tx.refreshToken.updateMany({
            where: { userId: courier.userId, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
      }
    });
    return this.findOne(id, user);
  }

  // --- Courier self-service -----------------------------------------------------

  async me(user: RequestUser) {
    const courier = await this.courierContext.requireCourier(user);
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: courier.tenantId } });
    const settings = resolveOrganizationSettings(tenant.settings);
    return {
      id: courier.id,
      displayName: courier.displayName,
      phone: courier.phone,
      vehicleType: courier.vehicleType,
      organization: {
        name: tenant.name,
        countryCode: tenant.countryCode,
        timezone: tenant.timezone,
      },
      proofPolicy: settings.proofPolicy,
      requireRecipientName: settings.requireRecipientName,
    };
  }

  async missions(user: RequestUser) {
    const courier = await this.courierContext.requireCourier(user);
    const shipments = await this.prisma.shipment.findMany({
      where: {
        tenantId: courier.tenantId,
        assignedCourierId: courier.id,
        status: { in: [...COURIER_STATUSES, ShipmentStatus.DELIVERY_FAILED] },
      },
      select: missionSelect,
      orderBy: { updatedAt: 'asc' },
    });
    return shipments
      .map(({ stops, ...s }) => ({ ...s, sequence: stops[0]?.sequence ?? null }))
      .sort((a, b) => (a.sequence ?? 1e9) - (b.sequence ?? 1e9));
  }

  async mission(shipmentId: string, user: RequestUser) {
    const courier = await this.courierContext.requireCourier(user);
    const shipment = await this.prisma.shipment.findFirst({
      where: { id: shipmentId, tenantId: courier.tenantId, assignedCourierId: courier.id },
      select: {
        ...missionSelect,
        events: {
          where: { isPublic: true },
          orderBy: { occurredAt: 'asc' },
          select: {
            id: true,
            toStatus: true,
            type: true,
            occurredAt: true,
            city: true,
            reason: true,
          },
        },
      },
    });
    if (!shipment)
      throw new NotFoundException(t('logistics.shipments.notFound', 'Shipment not found'));
    const { stops, ...rest } = shipment;
    return { ...rest, sequence: stops[0]?.sequence ?? null };
  }

  async tours(user: RequestUser) {
    const courier = await this.courierContext.requireCourier(user);
    return this.prisma.tour.findMany({
      where: {
        tenantId: courier.tenantId,
        courierId: courier.id,
        OR: [
          { status: { in: [...OPEN_TOUR_STATUSES] } },
          { endedAt: { gte: new Date(Date.now() - 7 * 86_400_000) } },
        ],
      },
      orderBy: [{ plannedDate: 'asc' }],
      select: {
        id: true,
        code: true,
        status: true,
        plannedDate: true,
        startedAt: true,
        endedAt: true,
        trackingActive: true,
        notes: true,
        stops: { select: { status: true } },
      },
    });
  }

  async history(user: RequestUser) {
    const courier = await this.courierContext.requireCourier(user);
    return this.prisma.deliveryProof.findMany({
      where: {
        courierId: courier.id,
        tenantId: courier.tenantId,
        recordedAt: { gte: new Date(Date.now() - HISTORY_DAYS * 86_400_000) },
      },
      orderBy: { occurredAt: 'desc' },
      take: 200,
      select: {
        id: true,
        outcome: true,
        occurredAt: true,
        reason: true,
        shipment: {
          select: {
            id: true,
            trackingNumber: true,
            recipient: { select: { name: true, city: true } },
          },
        },
      },
    });
  }
}
