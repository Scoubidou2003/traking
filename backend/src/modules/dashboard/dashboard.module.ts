import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { DeliveryOutcome, Prisma, ShipmentStatus, TourStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiAuthErrors } from '../../common/decorators/api-responses.decorator';
import { RequestUser } from '../../common/authz/types';
import { requireTenantId } from '../../common/authz/tenant-context';
import { LogisticsPermission as P } from '../../common/authz/logistics-rbac';
import { TERMINAL_STATUSES } from '../shipments/shipment-state-machine';

export class DashboardQueryDto {
  @ApiPropertyOptional({
    default: 30,
    minimum: 1,
    maximum: 365,
    description: 'Period length in days.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days?: number;
}

/**
 * Operational statistics. Every number is computed from the tenant's rows at
 * request time with indexed aggregate queries; the period is the last `days`
 * days up to now, and daily buckets use the organization's time zone. The
 * formulas are returned with the figures (`definitions`) so the UI can show
 * exactly what is counted.
 */
@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(user: RequestUser, days = 30) {
    const tenantId = requireTenantId(user);
    const now = new Date();
    const since = new Date(now.getTime() - days * 86_400_000);
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { timezone: true },
    });

    const [
      byStatus,
      createdInPeriod,
      deliveredInPeriod,
      failedShipments,
      attempts,
      returned,
      late,
      activeTours,
      avg,
    ] = await Promise.all([
      this.prisma.shipment.groupBy({ by: ['status'], where: { tenantId }, _count: { _all: true } }),
      this.prisma.shipment.count({ where: { tenantId, createdAt: { gte: since } } }),
      this.prisma.shipment.count({
        where: { tenantId, status: ShipmentStatus.DELIVERED, deliveredAt: { gte: since } },
      }),
      this.distinctShipmentsReaching(tenantId, ShipmentStatus.DELIVERY_FAILED, since),
      this.prisma.shipmentEvent.count({
        where: {
          tenantId,
          toStatus: ShipmentStatus.DELIVERY_ATTEMPTED,
          occurredAt: { gte: since },
        },
      }),
      this.distinctShipmentsReaching(tenantId, ShipmentStatus.RETURNED_TO_SENDER, since),
      this.prisma.shipment.count({
        where: {
          tenantId,
          estimatedDeliveryAt: { lt: now },
          status: { notIn: [...TERMINAL_STATUSES] },
        },
      }),
      this.prisma.tour.findMany({
        where: { tenantId, status: TourStatus.IN_PROGRESS },
        select: { courierId: true },
      }),
      this.prisma.$queryRaw<{ hours: number | null }[]>`
          SELECT AVG(EXTRACT(EPOCH FROM ("deliveredAt" - "pickedUpAt")) / 3600)::float AS hours
          FROM shipments
          WHERE "tenantId" = ${tenantId} AND status = 'DELIVERED'
            AND "deliveredAt" >= ${since} AND "pickedUpAt" IS NOT NULL`,
    ]);

    const counts = Object.fromEntries(byStatus.map((g) => [g.status, g._count._all])) as Partial<
      Record<ShipmentStatus, number>
    >;
    const sum = (...s: ShipmentStatus[]) => s.reduce((acc, k) => acc + (counts[k] ?? 0), 0);
    const decided = deliveredInPeriod + failedShipments;

    return {
      period: { days, from: since, to: now, timezone: tenant.timezone },
      totals: {
        all: byStatus.reduce((acc, g) => acc + g._count._all, 0),
        byStatus: counts,
        awaitingPickup: sum(ShipmentStatus.CREATED, ShipmentStatus.PICKUP_PENDING),
        inTransit: sum(
          ShipmentStatus.PICKED_UP,
          ShipmentStatus.AT_ORIGIN_HUB,
          ShipmentStatus.IN_TRANSIT,
          ShipmentStatus.AT_DESTINATION_HUB,
        ),
        withCouriers: sum(ShipmentStatus.ASSIGNED_TO_COURIER, ShipmentStatus.OUT_FOR_DELIVERY),
        exceptions: sum(
          ShipmentStatus.DELIVERY_ATTEMPTED,
          ShipmentStatus.DELIVERY_FAILED,
          ShipmentStatus.ON_HOLD,
        ),
        late,
      },
      periodStats: {
        created: createdInPeriod,
        delivered: deliveredInPeriod,
        failedShipments,
        deliveryAttempts: attempts,
        returned,
        successRate: decided > 0 ? deliveredInPeriod / decided : null,
        avgPickupToDeliveryHours: avg[0]?.hours ?? null,
      },
      live: {
        toursInProgress: activeTours.length,
        activeCouriers: new Set(activeTours.map((t) => t.courierId)).size,
      },
      definitions: {
        late: 'estimatedDeliveryAt is in the past and the shipment is not delivered, returned or cancelled',
        delivered: 'shipments whose deliveredAt falls in the period',
        failedShipments: 'distinct shipments that entered DELIVERY_FAILED in the period',
        deliveryAttempts: 'DELIVERY_ATTEMPTED events in the period (a shipment can have several)',
        returned: 'distinct shipments that reached RETURNED_TO_SENDER in the period',
        successRate:
          'delivered / (delivered + failedShipments); attempts and returns are not counted as failures',
        avgPickupToDeliveryHours:
          'mean of deliveredAt − pickedUpAt over delivered shipments of the period',
      },
    };
  }

  async volume(user: RequestUser, days = 30) {
    const tenantId = requireTenantId(user);
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { timezone: true },
    });
    const since = new Date(Date.now() - days * 86_400_000);
    const tz = tenant.timezone;
    const rows = await this.prisma.$queryRaw<
      { day: string; created: number; delivered: number }[]
    >(Prisma.sql`
      WITH created AS (
        SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}, 'YYYY-MM-DD') AS day, COUNT(*)::int AS n
        FROM shipments WHERE "tenantId" = ${tenantId} AND "createdAt" >= ${since} GROUP BY 1
      ), delivered AS (
        SELECT to_char(("deliveredAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}, 'YYYY-MM-DD') AS day, COUNT(*)::int AS n
        FROM shipments WHERE "tenantId" = ${tenantId} AND status = 'DELIVERED' AND "deliveredAt" >= ${since} GROUP BY 1
      )
      SELECT COALESCE(c.day, d.day) AS day, COALESCE(c.n, 0) AS created, COALESCE(d.n, 0) AS delivered
      FROM created c FULL OUTER JOIN delivered d ON c.day = d.day
      ORDER BY 1`);
    return { timezone: tz, days, series: rows };
  }

  async performance(user: RequestUser, days = 30) {
    const tenantId = requireTenantId(user);
    const since = new Date(Date.now() - days * 86_400_000);
    const [proofs, couriers, agencies] = await Promise.all([
      this.prisma.deliveryProof.groupBy({
        by: ['courierId', 'outcome'],
        where: { tenantId, occurredAt: { gte: since } },
        _count: { _all: true },
      }),
      this.prisma.courierProfile.findMany({
        where: { tenantId },
        select: { id: true, displayName: true },
      }),
      this.prisma.$queryRaw<
        { agencyId: string; code: string; name: string; delivered: number; failed: number }[]
      >`
        SELECT a.id AS "agencyId", a.code, a.name,
          COUNT(*) FILTER (WHERE s.status = 'DELIVERED' AND s."deliveredAt" >= ${since})::int AS delivered,
          COUNT(*) FILTER (WHERE s.status IN ('DELIVERY_FAILED','RETURN_IN_PROGRESS','RETURNED_TO_SENDER')
                           AND s."updatedAt" >= ${since})::int AS failed
        FROM agencies a
        LEFT JOIN shipments s ON s."destinationAgencyId" = a.id
        WHERE a."tenantId" = ${tenantId}
        GROUP BY a.id ORDER BY a.code`,
    ]);
    const names = new Map(couriers.map((c) => [c.id, c.displayName]));
    const perCourier = new Map<
      string,
      { courierId: string; name: string; delivered: number; attempted: number; failed: number }
    >();
    for (const g of proofs) {
      const row = perCourier.get(g.courierId) ?? {
        courierId: g.courierId,
        name: names.get(g.courierId) ?? '—',
        delivered: 0,
        attempted: 0,
        failed: 0,
      };
      if (g.outcome === DeliveryOutcome.DELIVERED) row.delivered += g._count._all;
      if (g.outcome === DeliveryOutcome.ATTEMPTED) row.attempted += g._count._all;
      if (g.outcome === DeliveryOutcome.FAILED) row.failed += g._count._all;
      perCourier.set(g.courierId, row);
    }
    return {
      days,
      couriers: [...perCourier.values()].sort((a, b) => b.delivered - a.delivered),
      agencies,
      definitions: {
        couriers: 'delivery outcomes recorded by each courier (proofs) during the period',
        agencies:
          'per destination agency: delivered = delivered in the period; failed = currently failed or returning, last changed in the period',
      },
    };
  }

  private async distinctShipmentsReaching(
    tenantId: string,
    status: ShipmentStatus,
    since: Date,
  ): Promise<number> {
    const rows = await this.prisma.shipmentEvent.findMany({
      where: { tenantId, toStatus: status, occurredAt: { gte: since } },
      distinct: ['shipmentId'],
      select: { shipmentId: true },
    });
    return rows.length;
  }
}

@ApiTags('Dashboard')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly service: DashboardService) {}

  @RequirePermissions(P.DASHBOARD_READ)
  @Get('summary')
  @ApiOperation({ summary: 'Key figures for the period, with their definitions' })
  summary(@Query() q: DashboardQueryDto, @CurrentUser() user: RequestUser) {
    return this.service.summary(user, q.days);
  }

  @RequirePermissions(P.DASHBOARD_READ)
  @Get('shipments')
  @ApiOperation({ summary: 'Daily created / delivered volume in the organization time zone' })
  volume(@Query() q: DashboardQueryDto, @CurrentUser() user: RequestUser) {
    return this.service.volume(user, q.days);
  }

  @RequirePermissions(P.DASHBOARD_READ)
  @Get('delivery-performance')
  @ApiOperation({ summary: 'Delivery outcomes per courier and per agency' })
  performance(@Query() q: DashboardQueryDto, @CurrentUser() user: RequestUser) {
    return this.service.performance(user, q.days);
  }
}

@Module({
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
