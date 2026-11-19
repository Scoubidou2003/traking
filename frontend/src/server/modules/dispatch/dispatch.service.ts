import { Injectable } from '@/server/core/nest';
import { ShipmentStatus, TourStatus, TourStopStatus } from '@prisma/client';
import { PrismaService } from '@/server/db/prisma';
import { RequestUser } from '@/server/common/authz/types';
import { requireTenantId } from '@/server/common/authz/tenant-context';
import { BusinessRuleException, NotFoundException } from '@/server/http/exceptions';
import { t } from '@/server/i18n/translate';
import { ToursService } from '@/server/modules/tours/tours.service';
import { LocationsService } from '@/server/modules/locations/locations.service';
import { RoutingService } from '@/server/modules/locations/routing.service';
import { TrailService } from '@/server/modules/locations/trail.service';
import { arrivalAt } from '@/server/modules/locations/arrival';
import { DemoDriveService } from '@/server/modules/dispatch/demo-drive.service';
import { RecipientLocatorService } from '@/server/modules/dispatch/recipient-locator.service';
import type { LatLng } from '@/server/modules/dispatch/geo';

/** Parcels the dispatcher can still give to a courier. */
const DISPATCHABLE: ShipmentStatus[] = [
  ShipmentStatus.CREATED,
  // Given to a courier without a tour (e.g. from the parcel page): still to be planned.
  ShipmentStatus.ASSIGNED_TO_COURIER,
  ShipmentStatus.PICKED_UP,
  ShipmentStatus.AT_ORIGIN_HUB,
  ShipmentStatus.AT_DESTINATION_HUB,
  ShipmentStatus.DELIVERY_ATTEMPTED,
  ShipmentStatus.DELIVERY_FAILED,
];
const OPEN_TOURS: TourStatus[] = [
  TourStatus.PLANNED,
  TourStatus.READY,
  TourStatus.IN_PROGRESS,
  TourStatus.PAUSED,
];
/** A fix older than this does not count as the vehicle's position. */
const CLOCK_SKEW_MS = 2 * 60_000;
/** Recent path of a vehicle sent to the board: the map moves it along the road. */
const BOARD_TRAIL_MS = 2 * 60_000;
const BOARD_TRAIL_MAX = 80;

const PARCEL_SELECT = {
  id: true,
  trackingNumber: true,
  status: true,
  recipient: {
    select: {
      name: true,
      addressLine1: true,
      city: true,
      postalCode: true,
      latitude: true,
      longitude: true,
    },
  },
} as const;

/**
 * One-screen dispatch: everything the board needs in one call, and shortcuts
 * that chain the existing tour operations (same rules, same audit trail):
 * giving parcels to a courier creates today's tour when needed; optimizing
 * reorders the pending stops; launching marks the tour ready (or, in demo
 * mode, starts it and drives it with the server-side simulator).
 */
@Injectable()
export class DispatchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tours: ToursService,
    private readonly locations: LocationsService,
    private readonly routing: RoutingService,
    private readonly trails: TrailService,
    private readonly drive: DemoDriveService,
    private readonly locator: RecipientLocatorService
  ) {}

  async board(user: RequestUser) {
    const tenantId = requireTenantId(user);
    const today = await this.today(tenantId);
    const [unassigned, couriers] = await Promise.all([
      this.prisma.shipment.findMany({
        where: { tenantId, status: { in: DISPATCHABLE }, currentTourId: null },
        orderBy: { createdAt: 'desc' },
        take: 200,
        select: { ...PARCEL_SELECT, createdAt: true },
      }),
      this.prisma.courierProfile.findMany({
        where: { tenantId, isActive: true },
        orderBy: { displayName: 'asc' },
        select: {
          id: true,
          displayName: true,
          phone: true,
          lastLatitude: true,
          lastLongitude: true,
          lastSeenAt: true,
        },
      }),
    ]);
    const tours = await this.prisma.tour.findMany({
      where: {
        tenantId,
        courierId: { in: couriers.map(c => c.id) },
        OR: [
          { status: { in: [TourStatus.IN_PROGRESS, TourStatus.PAUSED] } },
          { status: { in: [TourStatus.PLANNED, TourStatus.READY] }, plannedDate: today },
        ],
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        code: true,
        status: true,
        courierId: true,
        trackingActive: true,
        startedAt: true,
        stops: {
          where: { status: { not: TourStopStatus.REMOVED } },
          orderBy: { sequence: 'asc' },
          select: { sequence: true, status: true, shipment: { select: PARCEL_SELECT } },
        },
      },
    });
    const now = Date.now();
    const result = [];
    for (const c of couriers) {
      // Prefer the tour on the road, else today's planned one.
      const mine = tours.filter(x => x.courierId === c.id);
      const tour =
        mine.find(x => x.status === TourStatus.IN_PROGRESS || x.status === TourStatus.PAUSED) ??
        mine[0] ??
        null;
      const onRoad =
        tour?.startedAt &&
        c.lastSeenAt &&
        c.lastLatitude != null &&
        c.lastLongitude != null &&
        c.lastSeenAt.getTime() >= tour.startedAt.getTime() - CLOCK_SKEW_MS;
      // Recent fixes (newest first, put back in order): the vehicle glides along
      // them on the map, and the same rule as the recipient's page tells which
      // stop the courier is standing at.
      const recent = onRoad
        ? (
            await this.prisma.courierLocation.findMany({
              where: {
                tourId: tour.id,
                capturedAt: { gte: new Date(c.lastSeenAt!.getTime() - BOARD_TRAIL_MS) },
              },
              orderBy: { capturedAt: 'desc' },
              take: BOARD_TRAIL_MAX,
              select: {
                latitude: true,
                longitude: true,
                speedMps: true,
                heading: true,
                capturedAt: true,
              },
            })
          ).reverse()
        : [];
      const heading = recent[recent.length - 1]?.heading ?? null;
      const arrivedShipmentIds = recent.length
        ? (tour?.stops ?? [])
            .filter(s => {
              const r = s.shipment.recipient;
              return (
                s.status === TourStopStatus.PENDING &&
                r.latitude != null &&
                r.longitude != null &&
                arrivalAt(recent, { latitude: r.latitude, longitude: r.longitude }, false, now)
                  ?.arrival === 'AT_DOOR'
              );
            })
            .map(s => s.shipment.id)
        : [];
      result.push({
        id: c.id,
        displayName: c.displayName,
        phone: c.phone,
        position: onRoad
          ? {
              latitude: c.lastLatitude!,
              longitude: c.lastLongitude!,
              heading,
              ageSeconds: Math.max(0, Math.round((now - c.lastSeenAt!.getTime()) / 1000)),
              trail: this.trails.onRoads(
                recent.map(f => [f.latitude, f.longitude] as [number, number])
              ),
            }
          : null,
        tour: tour
          ? {
              id: tour.id,
              code: tour.code,
              status: tour.status,
              trackingActive: tour.trackingActive,
              stops: tour.stops.map(s => ({
                sequence: s.sequence,
                status: s.status,
                shipment: s.shipment,
              })),
              // Stops the courier is standing at, from GPS (same rule as the recipient's page).
              arrivedShipmentIds,
              demo: await this.drive.status(tour.id),
            }
          : null,
      });
    }
    // Parcels not on the map yet: locate their address in the background.
    this.locator.locateMissing(tenantId, [
      ...unassigned.filter(s => s.recipient.latitude == null).map(s => s.id),
      ...tours.flatMap(x =>
        x.stops
          .filter(s => s.status === TourStopStatus.PENDING && s.shipment.recipient.latitude == null)
          .map(s => s.shipment.id)
      ),
    ]);
    return {
      simulatorEnabled: this.locations.simulatorEnabled,
      unassigned,
      couriers: result,
    };
  }

  /** Give parcels to a courier: added to their open tour, created for today if needed. */
  async assign(shipmentIds: string[], courierId: string, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const courier = await this.prisma.courierProfile.findFirst({
      where: { id: courierId, tenantId, isActive: true },
      select: { id: true },
    });
    if (!courier) {
      throw new NotFoundException(t('logistics.couriers.notFound', 'Courier not found'));
    }
    const today = await this.today(tenantId);
    const open = await this.prisma.tour.findMany({
      where: {
        tenantId,
        courierId,
        OR: [
          { status: { in: [TourStatus.IN_PROGRESS, TourStatus.PAUSED] } },
          { status: { in: [TourStatus.PLANNED, TourStatus.READY] }, plannedDate: today },
        ],
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true, status: true },
    });
    const tour =
      open.find(x => x.status === TourStatus.IN_PROGRESS || x.status === TourStatus.PAUSED) ??
      open[0];
    if (!tour) {
      const created = await this.tours.create(
        { courierId, plannedDate: today.toISOString().slice(0, 10), shipmentIds },
        user
      );
      return { tourId: created.id };
    }
    await this.tours.addStops(tour.id, { shipmentIds }, user);
    // Demo: parcels joining a tour already on the road go out with the vehicle.
    if (tour.status === TourStatus.IN_PROGRESS && (await this.drive.status(tour.id)).running) {
      await this.tours.startOnBehalfForDemo(tour.id, user);
    }
    return { tourId: tour.id };
  }

  async unassign(shipmentId: string, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const shipment = await this.prisma.shipment.findFirst({
      where: { id: shipmentId, tenantId },
      select: { currentTourId: true },
    });
    if (!shipment?.currentTourId) {
      throw new NotFoundException(
        t('logistics.tours.stopNotFound', 'This shipment is not in the tour')
      );
    }
    await this.tours.removeStop(shipment.currentTourId, shipmentId, user);
    return { ok: true };
  }

  /** Road route of a tour: vehicle (or agency) → pending stops, in order. */
  async route(tourId: string, user: RequestUser) {
    const { start, stops } = await this.plan(tourId, user);
    const points = [...(start ? [start] : []), ...stops.filter(s => s.at).map(s => s.at!)];
    if (points.length < 2) return { distanceM: 0, durationS: 0, path: [] as LatLng[] };
    return this.routing.route(points);
  }

  /** Reorder the pending stops into the shortest road trip. */
  async optimize(tourId: string, user: RequestUser) {
    const { start, stops } = await this.plan(tourId, user);
    const located = stops.filter(s => s.at);
    const unlocated = stops.filter(s => !s.at);
    if (located.length >= 2) {
      const points = [...(start ? [start] : []), ...located.map(s => s.at!)];
      const order = await this.routing.bestOrder(points);
      const offset = start ? 1 : 0;
      const ordered = order.filter(i => i >= offset).map(i => located[i - offset]);
      await this.tours.reorder(
        tourId,
        { shipmentIds: [...ordered, ...unlocated].map(s => s.shipmentId) },
        user
      );
    }
    return this.route(tourId, user);
  }

  /** Real mode: the tour is ready and shows up in the courier's app. */
  async send(tourId: string, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const tour = await this.prisma.tour.findFirst({
      where: { id: tourId, tenantId },
      select: { status: true },
    });
    if (!tour) throw new NotFoundException(t('logistics.tours.notFound', 'Tour not found'));
    if (tour.status === TourStatus.PLANNED) await this.tours.markReady(tourId, user);
    return { ok: true };
  }

  /** Demo mode: start the tour in the courier's place and drive it automatically. */
  async demo(tourId: string, speedKmh: number, user: RequestUser) {
    this.locations.assertSimulatorEnabled();
    const tenantId = requireTenantId(user);
    const tour = await this.prisma.tour.findFirst({
      where: { id: tourId, tenantId, status: { in: OPEN_TOURS } },
      select: { id: true, code: true, courierId: true, status: true },
    });
    if (!tour) throw new NotFoundException(t('logistics.tours.notFound', 'Tour not found'));
    if (tour.status === TourStatus.PAUSED) {
      throw new BusinessRuleException(
        t('logistics.locations.trackingInactive', 'Location sharing is not active for this tour'),
        'TRACKING_NOT_ACTIVE'
      );
    }
    await this.tours.startOnBehalfForDemo(tourId, user);
    const { start } = await this.plan(tourId, user);
    await this.drive.start(tenantId, tourId, start, speedKmh);
    this.locations.auditSimulation(user, tour);
    return this.drive.status(tourId);
  }

  async stopDemo(tourId: string, user: RequestUser) {
    const tenantId = requireTenantId(user);
    // Only a tour of the caller's own organization (another tenant's id → 404).
    const tour = await this.prisma.tour.findFirst({
      where: { id: tourId, tenantId },
      select: { id: true },
    });
    if (!tour) throw new NotFoundException(t('logistics.tours.notFound', 'Tour not found'));
    await this.drive.stop(tourId);
    return this.drive.status(tourId);
  }

  // --- helpers ------------------------------------------------------------------

  /** Pending stops with their coordinates, and where the vehicle leaves from. */
  private async plan(tourId: string, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const tour = await this.prisma.tour.findFirst({
      where: { id: tourId, tenantId },
      select: {
        status: true,
        startedAt: true,
        agency: { select: { latitude: true, longitude: true } },
        courier: { select: { lastLatitude: true, lastLongitude: true, lastSeenAt: true } },
        stops: {
          where: { status: TourStopStatus.PENDING },
          orderBy: { sequence: 'asc' },
          select: {
            shipmentId: true,
            shipment: { select: { recipient: { select: { latitude: true, longitude: true } } } },
          },
        },
      },
    });
    if (!tour) throw new NotFoundException(t('logistics.tours.notFound', 'Tour not found'));
    const c = tour.courier;
    const onRoad =
      tour.startedAt &&
      c.lastSeenAt &&
      c.lastLatitude != null &&
      c.lastLongitude != null &&
      c.lastSeenAt.getTime() >= tour.startedAt.getTime() - CLOCK_SKEW_MS;
    const start: LatLng | null = onRoad
      ? [c.lastLatitude!, c.lastLongitude!]
      : tour.agency?.latitude != null && tour.agency.longitude != null
        ? [tour.agency.latitude, tour.agency.longitude]
        : null;
    const stops = tour.stops.map(s => {
      const r = s.shipment.recipient;
      return {
        shipmentId: s.shipmentId,
        at:
          r.latitude != null && r.longitude != null ? ([r.latitude, r.longitude] as LatLng) : null,
      };
    });
    return { start, stops };
  }

  /** Today's date (UTC midnight) in the organization's time zone, as tours store it. */
  private async today(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { timezone: true },
    });
    let iso: string;
    try {
      iso = new Intl.DateTimeFormat('en-CA', { timeZone: tenant?.timezone || 'UTC' }).format(
        new Date()
      );
    } catch {
      iso = new Date().toISOString().slice(0, 10);
    }
    return new Date(`${iso}T00:00:00.000Z`);
  }
}
