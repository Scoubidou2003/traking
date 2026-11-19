import { HttpStatus, Injectable } from '@/server/core/nest';
import {
  EventSource,
  Prisma,
  ShipmentEventType,
  ShipmentStatus,
  TourStatus,
  TourStopStatus,
} from '@prisma/client';
import { BusinessRuleException, NotFoundException } from '@/server/http/exceptions';
import { t } from '@/server/i18n/translate';
import {
  ShipmentLifecycleService,
  TransitionBatch,
} from '@/server/modules/shipments/shipment-lifecycle.service';
import { isTerminal, TRANSITIONS } from '@/server/modules/shipments/shipment-state-machine';

export type AssignableShipment = {
  id: string;
  tenantId: string;
  status: ShipmentStatus;
  version: number;
  assignedCourierId: string | null;
  currentTourId: string | null;
  destinationAgencyId: string | null;
};

export const OPEN_TOUR_STATUSES: readonly TourStatus[] = [
  TourStatus.PLANNED,
  TourStatus.READY,
  TourStatus.IN_PROGRESS,
  TourStatus.PAUSED,
];

/**
 * Assignment of shipments to couriers and tours. A shipment is "assigned" when
 * `assignedCourierId` is set; when it is also in a tour, a PENDING TourStop
 * exists. Previous stops are kept as REMOVED so the assignment history survives.
 */
@Injectable()
export class AssignmentService {
  constructor(private readonly lifecycle: ShipmentLifecycleService) {}

  async assign(
    tx: Prisma.TransactionClient,
    batch: TransitionBatch,
    input: {
      shipment: AssignableShipment;
      courierId: string;
      tourId?: string | null;
      actorUserId: string;
    }
  ): Promise<void> {
    const { shipment, courierId, actorUserId } = input;
    const tourId = input.tourId ?? null;

    if (isTerminal(shipment.status)) {
      throw new BusinessRuleException(
        t('logistics.shipments.terminal', 'This shipment is closed'),
        'SHIPMENT_CLOSED'
      );
    }
    if (shipment.status === ShipmentStatus.OUT_FOR_DELIVERY) {
      throw new BusinessRuleException(
        t(
          'logistics.shipments.outForDelivery',
          'The parcel is already out for delivery; record the outcome or bring it back to the hub first'
        ),
        'SHIPMENT_OUT_FOR_DELIVERY'
      );
    }

    const courier = await tx.courierProfile.findFirst({
      where: { id: courierId, tenantId: shipment.tenantId, isActive: true },
      select: { id: true },
    });
    if (!courier)
      throw new NotFoundException(t('logistics.couriers.notFound', 'Courier not found'));

    if (tourId) {
      const tour = await tx.tour.findFirst({
        where: { id: tourId, tenantId: shipment.tenantId },
        select: { id: true, status: true, courierId: true },
      });
      if (!tour) throw new NotFoundException(t('logistics.tours.notFound', 'Tour not found'));
      if (!OPEN_TOUR_STATUSES.includes(tour.status)) {
        throw new BusinessRuleException(
          t('logistics.tours.closed', 'This tour is closed'),
          'TOUR_CLOSED'
        );
      }
      if (tour.courierId !== courierId) {
        throw new BusinessRuleException(
          t('logistics.tours.courierMismatch', 'The tour belongs to another courier'),
          'TOUR_COURIER_MISMATCH',
          HttpStatus.UNPROCESSABLE_ENTITY
        );
      }
    }

    await this.closePendingStops(tx, shipment.id, tourId);
    if (tourId) await this.ensureStop(tx, tourId, shipment.id);

    const data = { assignedCourierId: courierId, currentTourId: tourId };
    const metadata = { courierId, tourId };

    if (shipment.status === ShipmentStatus.ASSIGNED_TO_COURIER) {
      // Re-assignment: no status change, but still a version bump + history row.
      const res = await tx.shipment.updateMany({
        where: { id: shipment.id, version: shipment.version },
        data: { ...data, version: { increment: 1 } },
      });
      if (res.count !== 1) {
        throw new BusinessRuleException(
          t(
            'logistics.shipments.concurrentUpdate',
            'The shipment was modified by someone else. Reload and try again.'
          ),
          'CONCURRENT_UPDATE'
        );
      }
      shipment.version += 1;
      await this.lifecycle.recordEvent(tx, {
        tenantId: shipment.tenantId,
        shipmentId: shipment.id,
        type: ShipmentEventType.ASSIGNMENT,
        occurredAt: new Date(),
        actorUserId,
        source: EventSource.WEB,
        isPublic: false,
        metadata,
      });
    } else {
      if (!TRANSITIONS[shipment.status].includes(ShipmentStatus.ASSIGNED_TO_COURIER)) {
        throw new BusinessRuleException(
          t(
            'logistics.shipments.notAssignable',
            'The shipment cannot be assigned in its current status'
          ),
          'INVALID_TRANSITION',
          HttpStatus.CONFLICT,
          { from: shipment.status, to: ShipmentStatus.ASSIGNED_TO_COURIER }
        );
      }
      await this.lifecycle.transition(tx, batch, {
        shipment,
        to: ShipmentStatus.ASSIGNED_TO_COURIER,
        actor: 'SYSTEM',
        actorUserId,
        source: EventSource.WEB,
        data,
        metadata,
      });
    }
    shipment.assignedCourierId = courierId;
    shipment.currentTourId = tourId;
  }

  /** Take a parcel back from its courier: it returns to the destination hub. */
  async unassign(
    tx: Prisma.TransactionClient,
    batch: TransitionBatch,
    input: { shipment: AssignableShipment; actorUserId: string; reason?: string }
  ): Promise<void> {
    const { shipment } = input;
    await this.closePendingStops(tx, shipment.id, null);
    await this.lifecycle.transition(tx, batch, {
      shipment,
      to: ShipmentStatus.AT_DESTINATION_HUB,
      actor: 'SYSTEM',
      actorUserId: input.actorUserId,
      source: EventSource.WEB,
      reason: input.reason ?? null,
      agencyId: shipment.destinationAgencyId,
      data: { assignedCourierId: null, currentTourId: null },
      metadata: { unassigned: true },
    });
  }

  /** Mark this shipment's PENDING stops REMOVED, except in `keepTourId`. */
  async closePendingStops(
    tx: Prisma.TransactionClient,
    shipmentId: string,
    keepTourId: string | null
  ) {
    await tx.tourStop.updateMany({
      where: {
        shipmentId,
        status: TourStopStatus.PENDING,
        ...(keepTourId && { tourId: { not: keepTourId } }),
      },
      data: { status: TourStopStatus.REMOVED },
    });
  }

  private async ensureStop(tx: Prisma.TransactionClient, tourId: string, shipmentId: string) {
    const existing = await tx.tourStop.findFirst({
      where: { tourId, shipmentId, status: TourStopStatus.PENDING },
      select: { id: true },
    });
    if (existing) return;
    const last = await tx.tourStop.aggregate({ where: { tourId }, _max: { sequence: true } });
    await tx.tourStop.create({
      data: { tourId, shipmentId, sequence: (last._max.sequence ?? 0) + 1 },
    });
  }
}
