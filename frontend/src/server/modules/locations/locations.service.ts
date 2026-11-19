import { HttpStatus, Injectable } from '@/server/core/nest';
import { ConfigService } from '@/server/config';
import { Cron, CronExpression } from '@/server/core/cron';
import { ApiProperty, ApiPropertyOptional } from '@/server/openapi/decorators';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsNumber,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { TourStatus, TourStopStatus } from '@prisma/client';
import { PrismaService } from '@/server/db/prisma';
import { AuditService } from '@/server/modules/audit/audit.service';
import { LoggerService } from '@/server/logging/logger';
import { RequestUser } from '@/server/common/authz/types';
import { requireTenantId } from '@/server/common/authz/tenant-context';
import { BusinessRuleException, NotFoundException } from '@/server/http/exceptions';
import { t } from '@/server/i18n/translate';
import { CourierContextService } from '@/server/modules/shipments/courier-context.service';
import { resolveOrganizationSettings } from '@/server/modules/organizations/organization-settings';
import { filterFixes } from '@/server/modules/locations/location-filter';

export class LocationPointDto {
  @ApiProperty() @IsNumber() @Min(-90) @Max(90) latitude: number;
  @ApiProperty() @IsNumber() @Min(-180) @Max(180) longitude: number;
  @ApiPropertyOptional({ description: 'Metres (browser `coords.accuracy`).' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100_000)
  accuracyM?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(100) speedMps?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(360) heading?: number;
  @ApiProperty({ description: 'Device time of the fix (UTC ISO).' })
  @IsDateString()
  capturedAt: string;
}

export class ReportLocationDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() tourId: string;

  @ApiProperty({
    type: [LocationPointDto],
    description: 'One fix, or a batch queued while offline.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(120)
  @ValidateNested({ each: true })
  @Type(() => LocationPointDto)
  points: LocationPointDto[];
}

export class SimulatePositionDto {
  @ApiProperty() @IsNumber() @Min(-90) @Max(90) latitude: number;
  @ApiProperty() @IsNumber() @Min(-180) @Max(180) longitude: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(60) speedMps?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(360) heading?: number;
}

export class TourTrackingDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() tourId: string;
}

/** Positions older than this are shown as stale on the live map. */
export const STALE_AFTER_SECONDS = 5 * 60;
const CLOCK_SKEW_MS = 2 * 60_000;
/** A simulator fix after this much silence opens a new (audited) session. */
const SIMULATION_SESSION_GAP_MS = 10 * 60_000;
export const SIMULATOR_SOURCE = 'simulator';

type LastFix = {
  lastLatitude: number | null;
  lastLongitude: number | null;
  lastSeenAt: Date | null;
};
type TrackedTour = {
  id: string;
  status: TourStatus;
  trackingActive: boolean;
  startedAt: Date | null;
};

/**
 * Courier geolocation. Positions are accepted ONLY for the caller's own tour,
 * only while that tour is IN_PROGRESS with tracking active — never outside a
 * tour. Live positions are visible to `locations:read`; the full trace of a
 * tour needs `locations:history` and every read of it is audited.
 */
@Injectable()
export class LocationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly courierContext: CourierContextService,
    private readonly audit: AuditService,
    private readonly logger: LoggerService,
    private readonly config: ConfigService
  ) {}

  /** Demo/test tool only: never enable in production (it forges positions). */
  get simulatorEnabled(): boolean {
    return this.config.get<string>('GPS_SIMULATOR_ENABLED') === 'true';
  }

  async report(dto: ReportLocationDto, user: RequestUser) {
    const courier = await this.courierContext.requireCourier(user);
    const tour = await this.prisma.tour.findFirst({
      where: { id: dto.tourId, tenantId: courier.tenantId, courierId: courier.id },
      select: { id: true, status: true, trackingActive: true, startedAt: true },
    });
    if (!tour) throw new NotFoundException(t('logistics.tours.notFound', 'Tour not found'));
    return this.ingest(courier.tenantId, courier, tour, dto.points, 'browser');
  }

  /**
   * GPS simulator (demo / acceptance tests): staff drive a courier's vehicle
   * from the live map. Fixes go through the same rules and filter as a real
   * phone and are stored with `source = 'simulator'`. Disabled unless
   * GPS_SIMULATOR_ENABLED=true; each new session is audited.
   */
  assertSimulatorEnabled() {
    if (!this.simulatorEnabled) {
      throw new BusinessRuleException(
        t('logistics.locations.simulatorDisabled', 'The GPS simulator is disabled'),
        'SIMULATOR_DISABLED',
        HttpStatus.FORBIDDEN
      );
    }
  }

  async simulate(tourId: string, dto: SimulatePositionDto, user: RequestUser) {
    this.assertSimulatorEnabled();
    const tenantId = requireTenantId(user);
    const recent = await this.prisma.courierLocation.findFirst({
      where: {
        tourId,
        tenantId,
        source: SIMULATOR_SOURCE,
        receivedAt: { gte: new Date(Date.now() - SIMULATION_SESSION_GAP_MS) },
      },
      select: { id: true },
    });
    const { result, tour } = await this.ingestSimulated(tenantId, tourId, dto);
    if (!recent) this.auditSimulation(user, tour);
    return result;
  }

  auditSimulation(user: RequestUser, tour: { id: string; code: string; courierId: string }) {
    void this.audit.log({
      action: 'GPS_SIMULATION_STARTED',
      actorUserId: user.id,
      actorEmail: user.email,
      resource: 'tours',
      resourceId: tour.id,
      metadata: { tourCode: tour.code, courierId: tour.courierId },
    });
  }

  /** One simulated fix for a tour of the tenant (same rules as a phone). */
  async ingestSimulated(tenantId: string, tourId: string, dto: SimulatePositionDto) {
    const tour = await this.prisma.tour.findFirst({
      where: { id: tourId, tenantId },
      select: {
        id: true,
        code: true,
        status: true,
        trackingActive: true,
        startedAt: true,
        courierId: true,
        courier: {
          select: { id: true, lastLatitude: true, lastLongitude: true, lastSeenAt: true },
        },
      },
    });
    if (!tour) throw new NotFoundException(t('logistics.tours.notFound', 'Tour not found'));
    const result = await this.ingest(
      tenantId,
      tour.courier,
      tour,
      [{ ...dto, accuracyM: 5, capturedAt: new Date().toISOString() }],
      SIMULATOR_SOURCE
    );
    return { result, tour };
  }

  private async ingest(
    tenantId: string,
    courier: LastFix & { id: string },
    tour: TrackedTour,
    points: LocationPointDto[],
    source: string
  ) {
    if (tour.status !== TourStatus.IN_PROGRESS || !tour.trackingActive || !tour.startedAt) {
      throw new BusinessRuleException(
        t('logistics.locations.trackingInactive', 'Location sharing is not active for this tour'),
        'TRACKING_NOT_ACTIVE'
      );
    }

    const previous =
      courier.lastSeenAt && courier.lastLatitude != null && courier.lastLongitude != null
        ? {
            latitude: courier.lastLatitude,
            longitude: courier.lastLongitude,
            capturedAt: courier.lastSeenAt,
          }
        : null;
    const { kept, ignored } = filterFixes(
      points.map(p => ({ ...p, capturedAt: new Date(p.capturedAt) })),
      previous,
      {
        notBefore: new Date(tour.startedAt.getTime() - CLOCK_SKEW_MS),
        notAfter: new Date(Date.now() + CLOCK_SKEW_MS),
      }
    );
    if (kept.length > 0) {
      const latest = kept[kept.length - 1];
      await this.prisma.$transaction([
        this.prisma.courierLocation.createMany({
          data: kept.map(p => ({
            tenantId,
            courierId: courier.id,
            tourId: tour.id,
            latitude: p.latitude,
            longitude: p.longitude,
            accuracyM: p.accuracyM,
            speedMps: p.speedMps,
            heading: p.heading,
            capturedAt: p.capturedAt,
            source,
          })),
        }),
        this.prisma.courierProfile.update({
          where: { id: courier.id },
          data: {
            lastLatitude: latest.latitude,
            lastLongitude: latest.longitude,
            lastAccuracyM: latest.accuracyM ?? null,
            lastSeenAt: latest.capturedAt,
          },
        }),
      ]);
    }
    return { accepted: kept.length, ignored, trackingActive: true };
  }

  async setTracking(dto: TourTrackingDto, user: RequestUser, active: boolean) {
    const courier = await this.courierContext.requireCourier(user);
    const tour = await this.prisma.tour.findFirst({
      where: { id: dto.tourId, tenantId: courier.tenantId, courierId: courier.id },
      select: { id: true, status: true },
    });
    if (!tour) throw new NotFoundException(t('logistics.tours.notFound', 'Tour not found'));
    if (active && tour.status !== TourStatus.IN_PROGRESS) {
      throw new BusinessRuleException(
        t(
          'logistics.locations.tourNotInProgress',
          'Location can only be shared during a tour in progress'
        ),
        'TOUR_NOT_IN_PROGRESS'
      );
    }
    await this.prisma.tour.update({ where: { id: tour.id }, data: { trackingActive: active } });
    return { tourId: tour.id, trackingActive: active };
  }

  /** Live map: couriers on a started tour, with their last known fix. */
  async live(user: RequestUser) {
    const tenantId = requireTenantId(user);
    const tours = await this.prisma.tour.findMany({
      where: { tenantId, status: { in: [TourStatus.IN_PROGRESS, TourStatus.PAUSED] } },
      select: {
        id: true,
        code: true,
        status: true,
        trackingActive: true,
        startedAt: true,
        courier: {
          select: {
            id: true,
            displayName: true,
            phone: true,
            lastLatitude: true,
            lastLongitude: true,
            lastAccuracyM: true,
            lastSeenAt: true,
          },
        },
        stops: { select: { status: true } },
      },
    });
    const now = Date.now();
    return tours.map(({ courier, stops, ...tour }) => {
      // A fix from before this tour started belongs to a previous tour: hide it.
      // Same clock-skew tolerance as report(): a device clock a few seconds
      // behind (or a just-cached fix) must not hide a fresh position.
      const valid =
        courier.lastSeenAt &&
        tour.startedAt &&
        courier.lastSeenAt.getTime() >= tour.startedAt.getTime() - CLOCK_SKEW_MS &&
        courier.lastLatitude != null;
      const ageSeconds = valid
        ? Math.max(0, Math.round((now - courier.lastSeenAt!.getTime()) / 1000))
        : null;
      return {
        tour,
        courier: { id: courier.id, displayName: courier.displayName, phone: courier.phone },
        position: valid
          ? {
              latitude: courier.lastLatitude!,
              longitude: courier.lastLongitude!,
              accuracyM: courier.lastAccuracyM,
              capturedAt: courier.lastSeenAt,
              ageSeconds,
              stale: ageSeconds! > STALE_AFTER_SECONDS,
            }
          : null,
        stops: {
          total: stops.filter(s => s.status !== TourStopStatus.REMOVED).length,
          delivered: stops.filter(s => s.status === TourStopStatus.DELIVERED).length,
          failed: stops.filter(s => s.status === TourStopStatus.FAILED).length,
          pending: stops.filter(s => s.status === TourStopStatus.PENDING).length,
        },
      };
    });
  }

  async tourTrace(tourId: string, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const tour = await this.prisma.tour.findFirst({
      where: { id: tourId, tenantId },
      select: { id: true, code: true },
    });
    if (!tour) throw new NotFoundException(t('logistics.tours.notFound', 'Tour not found'));
    const points = await this.prisma.courierLocation.findMany({
      where: { tourId, tenantId },
      orderBy: { capturedAt: 'asc' },
      select: { latitude: true, longitude: true, accuracyM: true, capturedAt: true },
      take: 5000,
    });
    void this.audit.log({
      action: 'LOCATION_HISTORY_VIEWED',
      actorUserId: user.id,
      actorEmail: user.email,
      resource: 'tours',
      resourceId: tourId,
      metadata: { points: points.length },
    });
    return { tour, points };
  }

  /**
   * Retention: purge fixes older than each organization's
   * `locationRetentionDays` (default 30) and forget stale "last positions".
   */
  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: 'location-retention' })
  async purgeExpired(): Promise<number> {
    const tenants = await this.prisma.tenant.findMany({ select: { id: true, settings: true } });
    let removed = 0;
    for (const tenant of tenants) {
      const days = resolveOrganizationSettings(tenant.settings).locationRetentionDays;
      const cutoff = new Date(Date.now() - days * 86_400_000);
      const res = await this.prisma.courierLocation.deleteMany({
        where: { tenantId: tenant.id, capturedAt: { lt: cutoff } },
      });
      await this.prisma.courierProfile.updateMany({
        where: { tenantId: tenant.id, lastSeenAt: { lt: cutoff } },
        data: { lastLatitude: null, lastLongitude: null, lastAccuracyM: null, lastSeenAt: null },
      });
      removed += res.count;
    }
    if (removed > 0)
      this.logger.log(`Purged ${removed} expired courier locations`, 'LocationsService');
    return removed;
  }
}
