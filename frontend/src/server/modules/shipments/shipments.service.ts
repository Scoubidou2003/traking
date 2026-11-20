import { HttpStatus, Injectable } from '@/server/core/nest';
import {
  BookingSource,
  EventSource,
  Prisma,
  ServiceLevel,
  ShipmentEventType,
  ShipmentStatus,
} from '@prisma/client';
import * as QRCode from 'qrcode';
import { ConfigService } from '@/server/config';
import { PrismaService } from '@/server/db/prisma';
import { AuditService } from '@/server/modules/audit/audit.service';
import { RequestUser } from '@/server/common/authz/types';
import { requireTenantId } from '@/server/common/authz/tenant-context';
import { LogisticsPermission } from '@/server/common/authz/logistics-rbac';
import {
  BusinessRuleException,
  NotFoundException,
  UnprocessableEntityException,
} from '@/server/http/exceptions';
import { clampPagination } from '@/server/common/utils/pagination.util';
import { stampCreate, stampUpdate } from '@/server/common/utils/actor-stamp.util';
import { t } from '@/server/i18n/translate';
import { resolveOrganizationSettings } from '@/server/modules/organizations/organization-settings';
import { ShipmentLifecycleService } from '@/server/modules/shipments/shipment-lifecycle.service';
import { AssignmentService } from '@/server/modules/shipments/assignment.service';
import {
  availableTransitions,
  COURIER_STATUSES,
  isTerminal,
} from '@/server/modules/shipments/shipment-state-machine';
import {
  generateTrackingNumber,
  normalizeTrackingNumber,
} from '@/server/modules/shipments/tracking-number.util';
import {
  AssignShipmentDto,
  CancelShipmentDto,
  CorrectShipmentDto,
  CreateShipmentDto,
  ListShipmentsQueryDto,
  TransitionShipmentDto,
  UpdateShipmentDto,
} from '@/server/modules/shipments/dto/shipments.dto';

const MAX_TRACKING_ATTEMPTS = 5;

export interface OnlineBookingFields {
  serviceLevel: ServiceLevel;
  quotedPriceMinor: number;
  currency: string;
  /** Collection address; absent when the customer drops the parcel at an agency. */
  pickupAddress?: Prisma.InputJsonValue | null;
}
const EXPORT_LIMIT = 10_000;

const listInclude = {
  recipient: { select: { name: true, city: true, countryCode: true } },
  assignedCourier: { select: { id: true, displayName: true } },
  originAgency: { select: { id: true, code: true, name: true } },
  destinationAgency: { select: { id: true, code: true, name: true } },
} satisfies Prisma.ShipmentInclude;

/** Departure / arrival places on the parcel's page: where they are, for the map. */
const placeSelect = {
  select: {
    id: true,
    code: true,
    name: true,
    addressLine1: true,
    postalCode: true,
    city: true,
    countryCode: true,
    latitude: true,
    longitude: true,
  },
} satisfies Prisma.AgencyDefaultArgs;

@Injectable()
export class ShipmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycle: ShipmentLifecycleService,
    private readonly assignment: AssignmentService,
    private readonly audit: AuditService,
    private readonly config: ConfigService
  ) {}

  // ---------------------------------------------------------------------------
  // Create
  // ---------------------------------------------------------------------------

  async create(dto: CreateShipmentDto, user: RequestUser) {
    const id = await this.createInTenant(requireTenantId(user), user.id, dto);
    return this.findOne(id, user);
  }

  /**
   * Shared creation path for back-office shipments and online bookings: same
   * tracking number generation, same CREATED event, same notifications. An
   * online booking asking for collection moves straight to PICKUP_PENDING.
   * Returns the new shipment id.
   */
  async createInTenant(
    tenantId: string,
    actorUserId: string,
    dto: CreateShipmentDto,
    booking?: OnlineBookingFields
  ): Promise<string> {
    if (!dto.recipientId === !dto.recipient) {
      throw new UnprocessableEntityException(
        t(
          'logistics.shipments.recipientChoice',
          'Provide either recipientId or recipient, not both'
        )
      );
    }
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const settings = resolveOrganizationSettings(tenant.settings);

    if (dto.customerId) await this.assertOwned('customer', dto.customerId, tenantId);
    if (dto.recipientId) await this.assertOwned('recipient', dto.recipientId, tenantId);
    const origin = dto.originAgencyId
      ? await this.activeAgency(dto.originAgencyId, tenantId)
      : null;
    if (dto.destinationAgencyId) await this.activeAgency(dto.destinationAgencyId, tenantId);
    // A collection-point parcel arrives at an agency: it must be named up front.
    const serviceLevel = booking?.serviceLevel ?? dto.serviceLevel;
    if (serviceLevel === ServiceLevel.RELAY && !dto.destinationAgencyId) {
      throw new UnprocessableEntityException(
        t('logistics.booking.relayRequired', 'Choose the collection point')
      );
    }

    for (let attempt = 1; ; attempt++) {
      const trackingNumber = generateTrackingNumber(settings.trackingPrefix);
      try {
        const id = await this.lifecycle.run(async (tx, batch) => {
          const recipientId =
            dto.recipientId ??
            (
              await tx.recipient.create({
                data: { ...dto.recipient!, tenantId, ...stampCreate(actorUserId) },
                select: { id: true },
              })
            ).id;
          const shipment = await tx.shipment.create({
            data: {
              tenantId,
              trackingNumber,
              customerId: dto.customerId,
              recipientId,
              originAgencyId: dto.originAgencyId,
              destinationAgencyId: dto.destinationAgencyId,
              description: dto.description,
              weightGrams: dto.weightGrams,
              lengthCm: dto.lengthCm,
              widthCm: dto.widthCm,
              heightCm: dto.heightCm,
              deliveryInstructions: dto.deliveryInstructions,
              estimatedDeliveryAt: dto.estimatedDeliveryAt
                ? new Date(dto.estimatedDeliveryAt)
                : null,
              externalReference: dto.externalReference,
              ...(dto.serviceLevel && { serviceLevel: dto.serviceLevel }),
              ...(booking && {
                bookingSource: BookingSource.ONLINE,
                serviceLevel: booking.serviceLevel,
                quotedPriceMinor: booking.quotedPriceMinor,
                currency: booking.currency,
                pickupRequested: !!booking.pickupAddress,
                pickupAddress: booking.pickupAddress ?? undefined,
              }),
              ...stampCreate(actorUserId),
            },
            select: { id: true, tenantId: true, status: true, version: true },
          });
          await this.lifecycle.recordCreation(tx, batch, {
            tenantId,
            shipmentId: shipment.id,
            actorUserId,
            agencyId: origin?.id,
            city: origin?.city,
          });
          if (booking?.pickupAddress) {
            await this.lifecycle.transition(tx, batch, {
              shipment,
              to: ShipmentStatus.PICKUP_PENDING,
              actor: 'SYSTEM',
              actorUserId,
              source: EventSource.WEB,
              metadata: { onlineBooking: true },
            });
          }
          return shipment.id;
        });
        return id;
      } catch (err) {
        const collision =
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002' &&
          String(err.meta?.target ?? '').includes('tracking');
        if (!collision || attempt >= MAX_TRACKING_ATTEMPTS) throw err;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Read
  // ---------------------------------------------------------------------------

  async list(query: ListShipmentsQueryDto, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const { page, limit, skip } = clampPagination(query.page, query.limit);
    const where = this.buildWhere(query, user, tenantId);
    const [data, total] = await this.prisma.$transaction([
      this.prisma.shipment.findMany({
        where,
        include: listInclude,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.shipment.count({ where }),
    ]);
    return { data, total, page, limit };
  }

  async findOne(id: string, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const shipment = await this.prisma.shipment.findFirst({
      where: { id, tenantId },
      include: {
        ...listInclude,
        originAgency: placeSelect,
        destinationAgency: placeSelect,
        recipient: true,
        customer: true,
        currentTour: { select: { id: true, code: true, status: true } },
        events: { orderBy: [{ occurredAt: 'asc' }, { recordedAt: 'asc' }] },
        proofs: {
          orderBy: { recordedAt: 'desc' },
          select: {
            id: true,
            outcome: true,
            recipientName: true,
            occurredAt: true,
            recordedAt: true,
            signatureKey: true,
            photoKey: true,
          },
        },
      },
    });
    if (!shipment)
      throw new NotFoundException(t('logistics.shipments.notFound', 'Shipment not found'));

    const canSeeRecipient = user.permissions.includes(LogisticsPermission.CUSTOMERS_READ);
    const actorNames = await this.actorNames(shipment.events.map(e => e.actorUserId));
    return {
      ...shipment,
      recipient: canSeeRecipient
        ? shipment.recipient
        : {
            name: shipment.recipient.name,
            city: shipment.recipient.city,
            countryCode: shipment.recipient.countryCode,
          },
      events: shipment.events.map(e => ({
        ...e,
        actorName: e.actorUserId ? actorNames.get(e.actorUserId) : null,
      })),
      // Keys never leave the server; the client only learns what was captured.
      proofs: shipment.proofs.map(({ signatureKey, photoKey, ...p }) => ({
        ...p,
        hasSignature: !!signatureKey,
        hasPhoto: !!photoKey,
      })),
      availableTransitions: user.permissions.includes(LogisticsPermission.SHIPMENTS_TRANSITION)
        ? availableTransitions(shipment.status, 'OPS')
        : [],
    };
  }

  async events(id: string, user: RequestUser) {
    const tenantId = requireTenantId(user);
    await this.loadForWrite(id, tenantId);
    return this.prisma.shipmentEvent.findMany({
      where: { shipmentId: id, tenantId },
      orderBy: [{ occurredAt: 'asc' }, { recordedAt: 'asc' }],
    });
  }

  async findByTrackingNumber(trackingNumber: string, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const shipment = await this.prisma.shipment.findFirst({
      where: { tenantId, trackingNumber: normalizeTrackingNumber(trackingNumber) },
      select: { id: true },
    });
    if (!shipment)
      throw new NotFoundException(t('logistics.shipments.notFound', 'Shipment not found'));
    return this.findOne(shipment.id, user);
  }

  /** QR code (SVG) encoding the public tracking URL — no personal data inside. */
  async qrSvg(id: string, user: RequestUser): Promise<string> {
    const tenantId = requireTenantId(user);
    const shipment = await this.prisma.shipment.findFirst({
      where: { id, tenantId },
      select: { trackingNumber: true },
    });
    if (!shipment)
      throw new NotFoundException(t('logistics.shipments.notFound', 'Shipment not found'));
    const base = this.config
      .get<string>('app.frontendUrl', 'http://localhost:3010')
      .replace(/\/$/, '');
    return QRCode.toString(`${base}/track/${shipment.trackingNumber}`, {
      type: 'svg',
      errorCorrectionLevel: 'M',
      margin: 1,
    });
  }

  async exportCsv(query: ListShipmentsQueryDto, user: RequestUser): Promise<string> {
    const tenantId = requireTenantId(user);
    const rows = await this.prisma.shipment.findMany({
      where: this.buildWhere(query, user, tenantId),
      include: listInclude,
      orderBy: { createdAt: 'desc' },
      take: EXPORT_LIMIT,
    });
    const header = [
      'trackingNumber',
      'status',
      'createdAt',
      'pickedUpAt',
      'deliveredAt',
      'estimatedDeliveryAt',
      'externalReference',
      'recipientName',
      'recipientCity',
      'recipientCountry',
      'originAgency',
      'destinationAgency',
      'courier',
      'weightGrams',
    ];
    const lines = rows.map(s =>
      [
        s.trackingNumber,
        s.status,
        s.createdAt.toISOString(),
        s.pickedUpAt?.toISOString(),
        s.deliveredAt?.toISOString(),
        s.estimatedDeliveryAt?.toISOString(),
        s.externalReference,
        s.recipient.name,
        s.recipient.city,
        s.recipient.countryCode,
        s.originAgency?.code,
        s.destinationAgency?.code,
        s.assignedCourier?.displayName,
        s.weightGrams,
      ]
        .map(csvCell)
        .join(',')
    );
    void this.audit.log({
      action: 'SHIPMENTS_EXPORTED',
      actorUserId: user.id,
      actorEmail: user.email,
      resource: 'shipments',
      metadata: { rows: rows.length, filters: JSON.parse(JSON.stringify(query)) },
    });
    return [header.join(','), ...lines].join('\n');
  }

  // ---------------------------------------------------------------------------
  // Write
  // ---------------------------------------------------------------------------

  async update(id: string, dto: UpdateShipmentDto, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const shipment = await this.loadForWrite(id, tenantId);
    if (isTerminal(shipment.status)) {
      throw new BusinessRuleException(
        t('logistics.shipments.terminalReadOnly', 'A closed shipment can no longer be edited'),
        'SHIPMENT_CLOSED'
      );
    }
    if (dto.destinationAgencyId) await this.activeAgency(dto.destinationAgencyId, tenantId);

    const { recipient, estimatedDeliveryAt, ...fields } = dto;
    const changed = [
      ...Object.keys(fields),
      ...(estimatedDeliveryAt !== undefined ? ['estimatedDeliveryAt'] : []),
      ...Object.keys(recipient ?? {}).map(k => `recipient.${k}`),
    ];
    if (changed.length === 0) return this.findOne(id, user);

    await this.lifecycle.run(async tx => {
      const res = await tx.shipment.updateMany({
        where: { id, tenantId, version: shipment.version },
        data: {
          ...fields,
          ...(estimatedDeliveryAt !== undefined && {
            estimatedDeliveryAt: estimatedDeliveryAt ? new Date(estimatedDeliveryAt) : null,
          }),
          version: { increment: 1 },
          ...stampUpdate(user.id),
        },
      });
      if (res.count !== 1) throw this.concurrent();
      if (recipient && Object.keys(recipient).length > 0) {
        await tx.recipient.update({
          where: { id: shipment.recipientId },
          data: { ...recipient, ...stampUpdate(user.id) },
        });
      }
      // Only field NAMES go to the history: values may be personal data.
      await this.lifecycle.recordEvent(tx, {
        tenantId,
        shipmentId: id,
        type: ShipmentEventType.INFO_UPDATED,
        occurredAt: new Date(),
        actorUserId: user.id,
        source: EventSource.WEB,
        isPublic: false,
        metadata: { fields: changed },
      });
    });
    return this.findOne(id, user);
  }

  async transition(id: string, dto: TransitionShipmentDto, user: RequestUser) {
    const tenantId = requireTenantId(user);
    if (dto.status === ShipmentStatus.DELIVERED) {
      throw new BusinessRuleException(
        t(
          'logistics.shipments.deliveredNeedsProof',
          'Delivery can only be confirmed with a proof of delivery'
        ),
        'PROOF_REQUIRED',
        HttpStatus.UNPROCESSABLE_ENTITY
      );
    }
    if (dto.status === ShipmentStatus.CANCELLED) {
      return this.cancel(id, { reason: dto.reason ?? '' }, user);
    }
    const agency = dto.agencyId ? await this.activeAgency(dto.agencyId, tenantId) : null;

    await this.lifecycle.run(async (tx, batch) => {
      if (await this.lifecycle.findReplay(tx, tenantId, dto.idempotencyKey)) return;
      const shipment = await this.loadForWrite(id, tenantId, tx);
      // Leaving the courier's hands (back to a hub, on hold, return) ends the assignment.
      const leavesCourier =
        COURIER_STATUSES.includes(shipment.status) && !COURIER_STATUSES.includes(dto.status);
      if (leavesCourier) await this.assignment.closePendingStops(tx, id, null);
      const hubAgencyId =
        agency?.id ??
        (dto.status === ShipmentStatus.AT_DESTINATION_HUB
          ? shipment.destinationAgencyId
          : dto.status === ShipmentStatus.AT_ORIGIN_HUB
            ? shipment.originAgencyId
            : null);
      const hub =
        agency ?? (hubAgencyId ? await tx.agency.findUnique({ where: { id: hubAgencyId } }) : null);
      await this.lifecycle.transition(tx, batch, {
        shipment,
        to: dto.status,
        actor: 'OPS',
        actorUserId: user.id,
        source: EventSource.WEB,
        reason: dto.reason,
        occurredAt: this.parseOccurredAt(dto.occurredAt),
        agencyId: hub?.id ?? null,
        city: hub?.city ?? null,
        idempotencyKey: dto.idempotencyKey,
        data: leavesCourier ? { assignedCourierId: null, currentTourId: null } : undefined,
      });
    });
    return this.findOne(id, user);
  }

  async cancel(id: string, dto: CancelShipmentDto, user: RequestUser) {
    const tenantId = requireTenantId(user);
    await this.lifecycle.run(async (tx, batch) => {
      const shipment = await this.loadForWrite(id, tenantId, tx);
      if (shipment.status === ShipmentStatus.OUT_FOR_DELIVERY) {
        throw new BusinessRuleException(
          t(
            'logistics.shipments.cancelOutForDelivery',
            'Bring the parcel back to the hub before cancelling it'
          ),
          'SHIPMENT_OUT_FOR_DELIVERY'
        );
      }
      await this.assignment.closePendingStops(tx, id, null);
      await this.lifecycle.transition(tx, batch, {
        shipment,
        to: ShipmentStatus.CANCELLED,
        actor: 'SYSTEM',
        actorUserId: user.id,
        source: EventSource.WEB,
        reason: dto.reason,
        data: { assignedCourierId: null, currentTourId: null },
      });
    });
    return this.findOne(id, user);
  }

  async assign(id: string, dto: AssignShipmentDto, user: RequestUser) {
    const tenantId = requireTenantId(user);
    await this.lifecycle.run(async (tx, batch) => {
      const shipment = await this.loadForWrite(id, tenantId, tx);
      await this.assignment.assign(tx, batch, {
        shipment,
        courierId: dto.courierId,
        tourId: dto.tourId,
        actorUserId: user.id,
      });
    });
    return this.findOne(id, user);
  }

  async unassign(id: string, reason: string | undefined, user: RequestUser) {
    const tenantId = requireTenantId(user);
    await this.lifecycle.run(async (tx, batch) => {
      const shipment = await this.loadForWrite(id, tenantId, tx);
      if (!shipment.assignedCourierId) {
        throw new BusinessRuleException(
          t('logistics.shipments.notAssigned', 'The shipment is not assigned'),
          'NOT_ASSIGNED'
        );
      }
      await this.assignment.unassign(tx, batch, { shipment, actorUserId: user.id, reason });
    });
    return this.findOne(id, user);
  }

  /**
   * Audited correction. The erroneous history stays untouched; a CORRECTION
   * event explains what was wrong and, if needed, forces the status. Never
   * reaches DELIVERED (that requires a proof) and never leaves a silent trace.
   */
  async correct(id: string, dto: CorrectShipmentDto, user: RequestUser) {
    const tenantId = requireTenantId(user);
    if (dto.status === ShipmentStatus.DELIVERED) {
      throw new BusinessRuleException(
        t(
          'logistics.shipments.deliveredNeedsProof',
          'Delivery can only be confirmed with a proof of delivery'
        ),
        'PROOF_REQUIRED',
        HttpStatus.UNPROCESSABLE_ENTITY
      );
    }
    const event = await this.lifecycle.run(async tx => {
      const shipment = await this.loadForWrite(id, tenantId, tx);
      if (dto.correctsEventId) {
        const target = await tx.shipmentEvent.findFirst({
          where: { id: dto.correctsEventId, shipmentId: id, tenantId },
          select: { id: true },
        });
        if (!target)
          throw new NotFoundException(t('logistics.shipments.eventNotFound', 'Event not found'));
      }
      if (dto.status && dto.status !== shipment.status) {
        const res = await tx.shipment.updateMany({
          where: { id, tenantId, version: shipment.version },
          data: {
            status: dto.status,
            version: { increment: 1 },
            ...(!COURIER_STATUSES.includes(dto.status) && {
              assignedCourierId: null,
              currentTourId: null,
            }),
            ...(dto.status !== ShipmentStatus.CANCELLED && {
              cancelledAt: null,
              cancelReason: null,
            }),
            ...stampUpdate(user.id),
          },
        });
        if (res.count !== 1) throw this.concurrent();
        if (!COURIER_STATUSES.includes(dto.status))
          await this.assignment.closePendingStops(tx, id, null);
      }
      return this.lifecycle.recordEvent(tx, {
        tenantId,
        shipmentId: id,
        type: ShipmentEventType.CORRECTION,
        fromStatus: dto.status ? shipment.status : null,
        toStatus: dto.status ?? null,
        reason: dto.reason,
        correctsEventId: dto.correctsEventId ?? null,
        occurredAt: new Date(),
        actorUserId: user.id,
        source: EventSource.WEB,
        isPublic: false,
      });
    });
    void this.audit.log({
      action: 'SHIPMENT_CORRECTED',
      actorUserId: user.id,
      actorEmail: user.email,
      resource: 'shipments',
      resourceId: id,
      metadata: {
        eventId: event.id,
        status: dto.status ?? null,
        correctsEventId: dto.correctsEventId ?? null,
      },
    });
    return this.findOne(id, user);
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  async loadForWrite(id: string, tenantId: string, tx: Prisma.TransactionClient = this.prisma) {
    const shipment = await tx.shipment.findFirst({
      where: { id, tenantId },
      select: {
        id: true,
        tenantId: true,
        status: true,
        version: true,
        recipientId: true,
        assignedCourierId: true,
        currentTourId: true,
        originAgencyId: true,
        destinationAgencyId: true,
      },
    });
    if (!shipment)
      throw new NotFoundException(t('logistics.shipments.notFound', 'Shipment not found'));
    return shipment;
  }

  private buildWhere(
    query: ListShipmentsQueryDto,
    user: RequestUser,
    tenantId: string
  ): Prisma.ShipmentWhereInput {
    const search = query.search?.trim();
    const canSearchRecipient = user.permissions.includes(LogisticsPermission.CUSTOMERS_READ);
    return {
      tenantId,
      ...(query.status?.length && { status: { in: query.status } }),
      ...(query.agencyId && {
        OR: [{ originAgencyId: query.agencyId }, { destinationAgencyId: query.agencyId }],
      }),
      ...(query.courierId && { assignedCourierId: query.courierId }),
      ...(query.customerId && { customerId: query.customerId }),
      ...((query.from || query.to) && {
        createdAt: {
          ...(query.from && { gte: new Date(query.from) }),
          ...(query.to && { lt: new Date(query.to) }),
        },
      }),
      ...(search && {
        AND: [
          {
            OR: [
              { trackingNumber: { contains: normalizeTrackingNumber(search) } },
              { externalReference: { contains: search, mode: 'insensitive' } },
              ...(canSearchRecipient
                ? [
                    { recipient: { name: { contains: search, mode: 'insensitive' as const } } },
                    { recipient: { phone: { contains: search.replace(/\s+/g, '') } } },
                  ]
                : []),
            ],
          },
        ],
      }),
    };
  }

  private async assertOwned(kind: 'customer' | 'recipient', id: string, tenantId: string) {
    const found =
      kind === 'customer'
        ? await this.prisma.customer.findFirst({
            where: { id, tenantId, isActive: true },
            select: { id: true },
          })
        : await this.prisma.recipient.findFirst({
            where: { id, tenantId, anonymizedAt: null },
            select: { id: true },
          });
    if (!found) {
      throw new NotFoundException(
        kind === 'customer'
          ? t('logistics.customers.notFound', 'Customer not found')
          : t('logistics.recipients.notFound', 'Recipient not found')
      );
    }
  }

  private async activeAgency(id: string, tenantId: string) {
    const agency = await this.prisma.agency.findFirst({ where: { id, tenantId, isActive: true } });
    if (!agency) throw new NotFoundException(t('logistics.agencies.notFound', 'Agency not found'));
    return agency;
  }

  /** Field time may be earlier than now (offline sync) but never in the future. */
  private parseOccurredAt(value?: string): Date {
    if (!value) return new Date();
    const date = new Date(value);
    if (date.getTime() > Date.now() + 2 * 60_000) {
      throw new UnprocessableEntityException(
        t('logistics.events.futureDate', 'The event date cannot be in the future')
      );
    }
    return date;
  }

  private async actorNames(ids: (string | null)[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter((id): id is string => !!id))];
    if (unique.length === 0) return new Map();
    const users = await this.prisma.user.findMany({
      where: { id: { in: unique } },
      select: { id: true, email: true, profile: { select: { firstName: true, lastName: true } } },
    });
    return new Map(
      users.map(u => [
        u.id,
        [u.profile?.firstName, u.profile?.lastName].filter(Boolean).join(' ') || u.email,
      ])
    );
  }

  private concurrent() {
    return new BusinessRuleException(
      t(
        'logistics.shipments.concurrentUpdate',
        'The shipment was modified by someone else. Reload and try again.'
      ),
      'CONCURRENT_UPDATE'
    );
  }
}

/** RFC 4180 cell, with a guard against spreadsheet formula injection. */
function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
