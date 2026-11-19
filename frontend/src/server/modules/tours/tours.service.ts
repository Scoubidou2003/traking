import { HttpStatus, Injectable } from '@/server/core/nest';
import { randomInt } from 'crypto';
import { EventSource, Prisma, ShipmentStatus, TourStatus, TourStopStatus } from '@prisma/client';
import { PrismaService } from '@/server/db/prisma';
import { RequestUser } from '@/server/common/authz/types';
import { requireTenantId } from '@/server/common/authz/tenant-context';
import { BusinessRuleException, NotFoundException } from '@/server/http/exceptions';
import { clampPagination } from '@/server/common/utils/pagination.util';
import { stampCreate, stampUpdate } from '@/server/common/utils/actor-stamp.util';
import { t } from '@/server/i18n/translate';
import { ShipmentLifecycleService } from '@/server/modules/shipments/shipment-lifecycle.service';
import { AssignmentService } from '@/server/modules/shipments/assignment.service';
import { CourierContextService } from '@/server/modules/shipments/courier-context.service';
import {
  AddStopsDto,
  CreateTourDto,
  ListToursQueryDto,
  ReorderStopsDto,
} from '@/server/modules/tours/dto/tours.dto';

/**
 * Tour lifecycle:
 *
 *   PLANNED ──ready──▶ READY ──start──▶ IN_PROGRESS ◀──resume── PAUSED
 *      │                 │                  │  └──────pause──────▶ │
 *      └──── cancel ─────┴──────────────────┼──────── cancel ──────┘
 *                                         complete ─▶ COMPLETED
 *
 * Start/pause/resume/complete are courier actions on their own tour; planning
 * and cancellation are dispatcher actions. GPS tracking (`trackingActive`) is
 * on exactly while the tour is IN_PROGRESS.
 */
export const TOUR_TRANSITIONS: Readonly<Record<TourStatus, readonly TourStatus[]>> = {
  [TourStatus.PLANNED]: [TourStatus.READY, TourStatus.IN_PROGRESS, TourStatus.CANCELLED],
  [TourStatus.READY]: [TourStatus.PLANNED, TourStatus.IN_PROGRESS, TourStatus.CANCELLED],
  [TourStatus.IN_PROGRESS]: [TourStatus.PAUSED, TourStatus.COMPLETED],
  [TourStatus.PAUSED]: [TourStatus.IN_PROGRESS, TourStatus.COMPLETED, TourStatus.CANCELLED],
  [TourStatus.COMPLETED]: [],
  [TourStatus.CANCELLED]: [],
};

const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';

@Injectable()
export class ToursService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycle: ShipmentLifecycleService,
    private readonly assignment: AssignmentService,
    private readonly courierContext: CourierContextService
  ) {}

  // --- Dispatcher side ------------------------------------------------------------

  async list(query: ListToursQueryDto, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const { page, limit, skip } = clampPagination(query.page, query.limit);
    const where: Prisma.TourWhereInput = {
      tenantId,
      ...(query.status && { status: query.status }),
      ...(query.courierId && { courierId: query.courierId }),
      ...(query.date && { plannedDate: new Date(query.date.slice(0, 10)) }),
    };
    const [tours, total] = await this.prisma.$transaction([
      this.prisma.tour.findMany({
        where,
        include: {
          courier: { select: { id: true, displayName: true } },
          agency: { select: { id: true, code: true } },
          stops: { select: { status: true } },
        },
        orderBy: [{ plannedDate: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.tour.count({ where }),
    ]);
    return { data: tours.map(tour => this.withProgress(tour)), total, page, limit };
  }

  async findOne(id: string, user: RequestUser) {
    const tenantId = requireTenantId(user);
    return this.load(id, { tenantId });
  }

  async create(dto: CreateTourDto, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const courier = await this.prisma.courierProfile.findFirst({
      where: { id: dto.courierId, tenantId, isActive: true },
      select: { id: true, agencyId: true },
    });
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
    const plannedDate = new Date(dto.plannedDate.slice(0, 10));

    for (let attempt = 1; ; attempt++) {
      try {
        const id = await this.lifecycle.run(async (tx, batch) => {
          const tour = await tx.tour.create({
            data: {
              tenantId,
              code: this.tourCode(plannedDate),
              courierId: courier.id,
              agencyId: dto.agencyId ?? courier.agencyId,
              plannedDate,
              notes: dto.notes,
              ...stampCreate(user.id),
            },
          });
          for (const shipmentId of dto.shipmentIds ?? []) {
            await this.assignOne(tx, batch, tenantId, shipmentId, tour.id, courier.id, user.id);
          }
          return tour.id;
        });
        return this.findOne(id, user);
      } catch (err) {
        const collision =
          err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
        if (!collision || attempt >= 5) throw err;
      }
    }
  }

  async addStops(id: string, dto: AddStopsDto, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const tour = await this.load(id, { tenantId });
    await this.lifecycle.run(async (tx, batch) => {
      for (const shipmentId of dto.shipmentIds) {
        await this.assignOne(tx, batch, tenantId, shipmentId, tour.id, tour.courierId, user.id);
      }
    });
    return this.findOne(id, user);
  }

  async removeStop(id: string, shipmentId: string, user: RequestUser) {
    const tenantId = requireTenantId(user);
    await this.load(id, { tenantId });
    await this.lifecycle.run(async (tx, batch) => {
      const stop = await tx.tourStop.findFirst({
        where: { tourId: id, shipmentId, status: TourStopStatus.PENDING },
      });
      if (!stop)
        throw new NotFoundException(
          t('logistics.tours.stopNotFound', 'This shipment is not in the tour')
        );
      const shipment = await tx.shipment.findFirstOrThrow({
        where: { id: shipmentId, tenantId },
        select: {
          id: true,
          tenantId: true,
          status: true,
          version: true,
          assignedCourierId: true,
          currentTourId: true,
          destinationAgencyId: true,
        },
      });
      await this.assignment.unassign(tx, batch, {
        shipment,
        actorUserId: user.id,
        reason: 'Removed from tour',
      });
    });
    return this.findOne(id, user);
  }

  async reorder(id: string, dto: ReorderStopsDto, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const tour = await this.load(id, { tenantId });
    const pending = tour.stops.filter(s => s.status === TourStopStatus.PENDING);
    const same =
      pending.length === dto.shipmentIds.length &&
      pending.every(s => dto.shipmentIds.includes(s.shipmentId));
    if (!same) {
      throw new BusinessRuleException(
        t(
          'logistics.tours.reorderMismatch',
          'The new order must contain exactly the pending stops'
        ),
        'REORDER_MISMATCH',
        HttpStatus.UNPROCESSABLE_ENTITY
      );
    }
    const base = Math.max(0, ...tour.stops.map(s => s.sequence));
    await this.prisma.$transaction(
      dto.shipmentIds.map((shipmentId, i) =>
        this.prisma.tourStop.updateMany({
          where: { tourId: id, shipmentId, status: TourStopStatus.PENDING },
          data: { sequence: base + i + 1 },
        })
      )
    );
    return this.findOne(id, user);
  }

  async markReady(id: string, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const tour = await this.load(id, { tenantId });
    await this.move(tour, TourStatus.READY, user.id);
    return this.findOne(id, user);
  }

  /** Assigned parcels go back to the hub; refused while one is out for delivery. */
  async cancel(id: string, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const tour = await this.load(id, { tenantId });
    this.assertTransition(tour.status, TourStatus.CANCELLED);
    await this.lifecycle.run(async (tx, batch) => {
      const shipments = await tx.shipment.findMany({
        where: { tenantId, currentTourId: id },
        select: {
          id: true,
          tenantId: true,
          status: true,
          version: true,
          assignedCourierId: true,
          currentTourId: true,
          destinationAgencyId: true,
        },
      });
      if (shipments.some(s => s.status === ShipmentStatus.OUT_FOR_DELIVERY)) {
        throw new BusinessRuleException(
          t('logistics.tours.cancelWithParcels', 'Parcels are still out for delivery in this tour'),
          'TOUR_HAS_PARCELS_OUT'
        );
      }
      for (const shipment of shipments) {
        await this.assignment.unassign(tx, batch, {
          shipment,
          actorUserId: user.id,
          reason: 'Tour cancelled',
        });
      }
      await this.setStatus(tx, tour, TourStatus.CANCELLED, {
        trackingActive: false,
        endedAt: new Date(),
      });
    });
    return this.findOne(id, user);
  }

  // --- Courier side ------------------------------------------------------------------

  /**
   * Start: the courier takes the parcels assigned to this tour — each one moves
   * to OUT_FOR_DELIVERY — and GPS tracking becomes allowed for this tour only.
   */
  async start(id: string, user: RequestUser) {
    const courier = await this.courierContext.requireCourier(user);
    const tour = await this.load(id, { tenantId: courier.tenantId, courierId: courier.id });
    this.assertTransition(tour.status, TourStatus.IN_PROGRESS);
    await this.launch(tour, courier.tenantId, courier.id, user.id, EventSource.COURIER_APP);
    return this.courierView(id, courier.id);
  }

  /**
   * DEMO ONLY (GPS simulator enabled — checked by the caller): staff start the
   * tour in the courier's place so a simulated vehicle can drive it. Also sends
   * out parcels added to a tour already in progress. Events are marked
   * `simulated` and sourced SYSTEM so they never pass for a real courier action.
   */
  async startOnBehalfForDemo(id: string, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const tour = await this.load(id, { tenantId });
    if (tour.status !== TourStatus.IN_PROGRESS) {
      this.assertTransition(tour.status, TourStatus.IN_PROGRESS);
    }
    await this.launch(tour, tenantId, tour.courierId, user.id, EventSource.SYSTEM, {
      simulated: true,
    });
    return this.findOne(id, user);
  }

  private async launch(
    tour: { id: string; status: TourStatus; version: number },
    tenantId: string,
    courierId: string,
    actorUserId: string,
    source: EventSource,
    extra: Record<string, unknown> = {}
  ) {
    const id = tour.id;
    const busy = await this.prisma.tour.findFirst({
      where: {
        courierId,
        status: { in: [TourStatus.IN_PROGRESS, TourStatus.PAUSED] },
        id: { not: id },
      },
      select: { code: true },
    });
    if (busy) {
      throw new BusinessRuleException(
        t(
          'logistics.tours.anotherInProgress',
          'Finish your current tour before starting another one'
        ),
        'ANOTHER_TOUR_IN_PROGRESS'
      );
    }
    await this.lifecycle.run(async (tx, batch) => {
      if (tour.status !== TourStatus.IN_PROGRESS) {
        await this.setStatus(tx, tour, TourStatus.IN_PROGRESS, {
          trackingActive: true,
          startedAt: new Date(),
        });
      }
      const shipments = await tx.shipment.findMany({
        where: {
          tenantId,
          currentTourId: id,
          status: ShipmentStatus.ASSIGNED_TO_COURIER,
        },
        select: {
          id: true,
          tenantId: true,
          status: true,
          version: true,
          recipient: { select: { city: true } },
        },
      });
      for (const { recipient, ...shipment } of shipments) {
        await this.lifecycle.transition(tx, batch, {
          shipment,
          to: ShipmentStatus.OUT_FOR_DELIVERY,
          actor: 'COURIER',
          actorUserId,
          source,
          city: recipient.city,
          metadata: { tourId: id, ...extra },
        });
      }
    });
  }

  async pause(id: string, user: RequestUser) {
    const courier = await this.courierContext.requireCourier(user);
    const tour = await this.load(id, { tenantId: courier.tenantId, courierId: courier.id });
    await this.move(tour, TourStatus.PAUSED, user.id, { trackingActive: false });
    return this.courierView(id, courier.id);
  }

  async resume(id: string, user: RequestUser) {
    const courier = await this.courierContext.requireCourier(user);
    const tour = await this.load(id, { tenantId: courier.tenantId, courierId: courier.id });
    // Only a paused tour resumes; a planned one must go through start().
    if (tour.status !== TourStatus.PAUSED) {
      throw new BusinessRuleException(
        t('logistics.tours.invalidTransition', 'This tour cannot change to that status now'),
        'INVALID_TOUR_TRANSITION'
      );
    }
    await this.move(tour, TourStatus.IN_PROGRESS, user.id, { trackingActive: true });
    return this.courierView(id, courier.id);
  }

  /**
   * Complete: refused while a parcel of the tour is still OUT_FOR_DELIVERY
   * (its outcome must be recorded first). Parcels left after an attempt stay in
   * their status and are released from the tour so they can be re-planned.
   */
  async complete(id: string, user: RequestUser) {
    const courier = await this.courierContext.requireCourier(user);
    const tour = await this.load(id, { tenantId: courier.tenantId, courierId: courier.id });
    this.assertTransition(tour.status, TourStatus.COMPLETED);
    const outForDelivery = await this.prisma.shipment.count({
      where: {
        currentTourId: id,
        status: { in: [ShipmentStatus.OUT_FOR_DELIVERY, ShipmentStatus.ASSIGNED_TO_COURIER] },
      },
    });
    if (outForDelivery > 0) {
      throw new BusinessRuleException(
        t(
          'logistics.tours.pendingStops',
          'Record the outcome of every parcel before completing the tour',
          {
            count: outForDelivery,
          }
        ),
        'TOUR_HAS_PENDING_STOPS',
        HttpStatus.CONFLICT,
        { pending: outForDelivery }
      );
    }
    await this.prisma.$transaction(async tx => {
      await this.setStatus(tx, tour, TourStatus.COMPLETED, {
        trackingActive: false,
        endedAt: new Date(),
      });
      await tx.tourStop.updateMany({
        where: { tourId: id, status: TourStopStatus.PENDING },
        data: { status: TourStopStatus.FAILED, completedAt: new Date() },
      });
      await tx.shipment.updateMany({ where: { currentTourId: id }, data: { currentTourId: null } });
    });
    return this.courierView(id, courier.id);
  }

  /** Tour detail for the courier app (recipient data limited to what delivery needs). */
  async courierView(id: string, courierId: string) {
    const tour = await this.prisma.tour.findFirst({
      where: { id, courierId },
      include: {
        stops: {
          where: { status: { not: TourStopStatus.REMOVED } },
          orderBy: { sequence: 'asc' },
          include: {
            shipment: {
              select: {
                id: true,
                trackingNumber: true,
                status: true,
                deliveryInstructions: true,
                recipient: {
                  select: {
                    name: true,
                    phone: true,
                    addressLine1: true,
                    addressLine2: true,
                    city: true,
                    postalCode: true,
                    instructions: true,
                    latitude: true,
                    longitude: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!tour) throw new NotFoundException(t('logistics.tours.notFound', 'Tour not found'));
    return tour;
  }

  async courierTour(id: string, user: RequestUser) {
    const courier = await this.courierContext.requireCourier(user);
    return this.courierView(id, courier.id);
  }

  // --- Helpers --------------------------------------------------------------------

  private async assignOne(
    tx: Prisma.TransactionClient,
    batch: Parameters<AssignmentService['assign']>[1],
    tenantId: string,
    shipmentId: string,
    tourId: string,
    courierId: string,
    actorUserId: string
  ) {
    const shipment = await tx.shipment.findFirst({
      where: { id: shipmentId, tenantId },
      select: {
        id: true,
        tenantId: true,
        status: true,
        version: true,
        assignedCourierId: true,
        currentTourId: true,
        destinationAgencyId: true,
      },
    });
    if (!shipment)
      throw new NotFoundException(t('logistics.shipments.notFound', 'Shipment not found'));
    await this.assignment.assign(tx, batch, { shipment, courierId, tourId, actorUserId });
  }

  private async load(id: string, scope: { tenantId: string; courierId?: string }) {
    const tour = await this.prisma.tour.findFirst({
      where: {
        id,
        tenantId: scope.tenantId,
        ...(scope.courierId && { courierId: scope.courierId }),
      },
      include: {
        courier: { select: { id: true, displayName: true, phone: true } },
        agency: { select: { id: true, code: true, name: true } },
        stops: {
          orderBy: { sequence: 'asc' },
          include: {
            shipment: {
              select: {
                id: true,
                trackingNumber: true,
                status: true,
                recipient: {
                  select: {
                    name: true,
                    city: true,
                    addressLine1: true,
                    postalCode: true,
                    latitude: true,
                    longitude: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!tour) throw new NotFoundException(t('logistics.tours.notFound', 'Tour not found'));
    return this.withProgress(tour);
  }

  private withProgress<T extends { stops: { status: TourStopStatus }[] }>(tour: T) {
    const live = tour.stops.filter(s => s.status !== TourStopStatus.REMOVED);
    return {
      ...tour,
      progress: {
        total: live.length,
        delivered: live.filter(s => s.status === TourStopStatus.DELIVERED).length,
        failed: live.filter(s => s.status === TourStopStatus.FAILED).length,
        pending: live.filter(s => s.status === TourStopStatus.PENDING).length,
      },
    };
  }

  private assertTransition(from: TourStatus, to: TourStatus) {
    if (!TOUR_TRANSITIONS[from].includes(to)) {
      throw new BusinessRuleException(
        t('logistics.tours.invalidTransition', 'This tour cannot change to that status now'),
        'INVALID_TOUR_TRANSITION',
        HttpStatus.CONFLICT,
        { from, to }
      );
    }
  }

  private async move(
    tour: { id: string; status: TourStatus; version: number },
    to: TourStatus,
    actorId: string,
    extra: Prisma.TourUncheckedUpdateManyInput = {}
  ) {
    this.assertTransition(tour.status, to);
    await this.setStatus(this.prisma, tour, to, { ...extra, ...stampUpdate(actorId) });
  }

  private async setStatus(
    db: Prisma.TransactionClient,
    tour: { id: string; status: TourStatus; version: number },
    to: TourStatus,
    extra: Prisma.TourUncheckedUpdateManyInput
  ) {
    this.assertTransition(tour.status, to);
    const res = await db.tour.updateMany({
      where: { id: tour.id, version: tour.version },
      data: { ...extra, status: to, version: { increment: 1 } },
    });
    if (res.count !== 1) {
      throw new BusinessRuleException(
        t(
          'logistics.tours.concurrentUpdate',
          'The tour was modified meanwhile. Reload and try again.'
        ),
        'CONCURRENT_UPDATE'
      );
    }
    tour.version += 1;
    tour.status = to;
  }

  private tourCode(date: Date): string {
    const d = date.toISOString().slice(2, 10).replace(/-/g, '');
    let suffix = '';
    for (let i = 0; i < 4; i++) suffix += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    return `T-${d}-${suffix}`;
  }
}
