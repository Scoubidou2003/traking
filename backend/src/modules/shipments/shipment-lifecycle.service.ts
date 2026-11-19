import { HttpStatus, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  EventSource,
  Prisma,
  ShipmentEvent,
  ShipmentEventType,
  ShipmentStatus,
} from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { BusinessRuleException } from '../../common/exceptions/custom-exceptions';
import { t } from '../../common/i18n/translate.util';
import { checkTransition, TransitionActor } from './shipment-state-machine';

export const SHIPMENT_STATUS_CHANGED = 'shipment.status_changed';

export interface ShipmentStatusChangedEvent {
  tenantId: string;
  shipmentId: string;
  eventId: string;
  fromStatus: ShipmentStatus | null;
  toStatus: ShipmentStatus;
}

export interface TransitionInput {
  shipment: { id: string; tenantId: string; status: ShipmentStatus; version: number };
  to: ShipmentStatus;
  actor: TransitionActor;
  actorUserId: string | null;
  source: EventSource;
  reason?: string | null;
  description?: string | null;
  occurredAt?: Date;
  agencyId?: string | null;
  city?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  idempotencyKey?: string | null;
  metadata?: Prisma.InputJsonValue;
  /** Extra columns written atomically with the status (assignment, timestamps…). */
  data?: Prisma.ShipmentUncheckedUpdateManyInput;
}

/** Collects events raised inside a transaction; published only after commit. */
export class TransitionBatch {
  readonly changes: ShipmentStatusChangedEvent[] = [];
}

/**
 * The single writer of `shipments.status`.
 *
 * Guarantees:
 *  - the move is legal for the actor (shipment-state-machine);
 *  - status and history never diverge: the status update and its event row are
 *    written in the caller's transaction;
 *  - concurrent writers cannot both win: the update is conditioned on the
 *    `version` the caller read (optimistic locking) and bumps it;
 *  - notifications are triggered only after the transaction committed.
 */
@Injectable()
export class ShipmentLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
  ) {}

  /**
   * Run `work` in a transaction and publish the status changes it recorded
   * once (and only if) it committed.
   */
  async run<T>(
    work: (tx: Prisma.TransactionClient, batch: TransitionBatch) => Promise<T>,
  ): Promise<T> {
    const batch = new TransitionBatch();
    const result = await this.prisma.$transaction((tx) => work(tx, batch), {
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      timeout: 15_000,
    });
    for (const change of batch.changes) this.events.emit(SHIPMENT_STATUS_CHANGED, change);
    return result;
  }

  /** Returns the event already recorded under this idempotency key, if any. */
  async findReplay(
    tx: Prisma.TransactionClient,
    tenantId: string,
    idempotencyKey?: string | null,
  ): Promise<ShipmentEvent | null> {
    if (!idempotencyKey) return null;
    return tx.shipmentEvent.findUnique({
      where: { tenantId_idempotencyKey: { tenantId, idempotencyKey } },
    });
  }

  async transition(
    tx: Prisma.TransactionClient,
    batch: TransitionBatch,
    input: TransitionInput,
  ): Promise<ShipmentEvent> {
    const { shipment, to } = input;
    const check = checkTransition(shipment.status, to, input.actor, input.reason);
    if (!check.ok) {
      throw new BusinessRuleException(
        t('logistics.shipments.invalidTransition', 'This status change is not allowed', {
          from: shipment.status,
          to,
        }),
        check.code === 'REASON_REQUIRED' ? 'REASON_REQUIRED' : 'INVALID_TRANSITION',
        check.code === 'REASON_REQUIRED' ? HttpStatus.UNPROCESSABLE_ENTITY : HttpStatus.CONFLICT,
        { from: shipment.status, to, rule: check.code },
      );
    }

    const occurredAt = input.occurredAt ?? new Date();
    const updated = await tx.shipment.updateMany({
      where: { id: shipment.id, tenantId: shipment.tenantId, version: shipment.version },
      data: {
        ...input.data,
        status: to,
        version: { increment: 1 },
        ...(to === ShipmentStatus.PICKED_UP && { pickedUpAt: occurredAt }),
        ...(to === ShipmentStatus.DELIVERED && { deliveredAt: occurredAt }),
        ...(to === ShipmentStatus.CANCELLED && {
          cancelledAt: occurredAt,
          cancelReason: input.reason ?? null,
        }),
        ...((to === ShipmentStatus.DELIVERY_FAILED || to === ShipmentStatus.DELIVERY_ATTEMPTED) && {
          failedAttempts: { increment: 1 },
        }),
      },
    });
    if (updated.count !== 1) {
      throw new BusinessRuleException(
        t(
          'logistics.shipments.concurrentUpdate',
          'The shipment was modified by someone else. Reload and try again.',
        ),
        'CONCURRENT_UPDATE',
      );
    }
    shipment.version += 1;

    const event = await this.recordEvent(tx, {
      tenantId: shipment.tenantId,
      shipmentId: shipment.id,
      type: ShipmentEventType.STATUS_CHANGE,
      fromStatus: shipment.status,
      toStatus: to,
      reason: input.reason ?? null,
      description: input.description ?? null,
      agencyId: input.agencyId ?? null,
      city: input.city ?? null,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      occurredAt,
      actorUserId: input.actorUserId,
      source: input.source,
      idempotencyKey: input.idempotencyKey ?? null,
      metadata: input.metadata,
    });

    batch.changes.push({
      tenantId: shipment.tenantId,
      shipmentId: shipment.id,
      eventId: event.id,
      fromStatus: shipment.status,
      toStatus: to,
    });
    shipment.status = to;
    return event;
  }

  /** Non-status history entry (scan, assignment, info update, correction, note). */
  recordEvent(
    tx: Prisma.TransactionClient,
    data: Prisma.ShipmentEventUncheckedCreateInput,
  ): Promise<ShipmentEvent> {
    return tx.shipmentEvent.create({ data });
  }

  /** Initial CREATED entry, published like any other change. */
  async recordCreation(
    tx: Prisma.TransactionClient,
    batch: TransitionBatch,
    input: {
      tenantId: string;
      shipmentId: string;
      actorUserId: string;
      city?: string | null;
      agencyId?: string | null;
    },
  ): Promise<ShipmentEvent> {
    const event = await this.recordEvent(tx, {
      tenantId: input.tenantId,
      shipmentId: input.shipmentId,
      type: ShipmentEventType.STATUS_CHANGE,
      fromStatus: null,
      toStatus: ShipmentStatus.CREATED,
      agencyId: input.agencyId ?? null,
      city: input.city ?? null,
      occurredAt: new Date(),
      actorUserId: input.actorUserId,
      source: EventSource.WEB,
    });
    batch.changes.push({
      tenantId: input.tenantId,
      shipmentId: input.shipmentId,
      eventId: event.id,
      fromStatus: null,
      toStatus: ShipmentStatus.CREATED,
    });
    return event;
  }
}
