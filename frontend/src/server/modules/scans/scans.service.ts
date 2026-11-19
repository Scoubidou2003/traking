import { HttpStatus, Injectable } from '@/server/core/nest';
import { ApiProperty, ApiPropertyOptional } from '@/server/openapi/decorators';
import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { EventSource, ShipmentStatus, TourStatus } from '@prisma/client';
import { PrismaService } from '@/server/db/prisma';
import { RequestUser } from '@/server/common/authz/types';
import { requireTenantId } from '@/server/common/authz/tenant-context';
import { LogisticsPermission } from '@/server/common/authz/logistics-rbac';
import {
  BadRequestException,
  BusinessRuleException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@/server/http/exceptions';
import { t } from '@/server/i18n/translate';
import { ShipmentLifecycleService } from '@/server/modules/shipments/shipment-lifecycle.service';
import { AssignmentService } from '@/server/modules/shipments/assignment.service';
import { CourierContextService } from '@/server/modules/shipments/courier-context.service';
import {
  COURIER_STATUSES,
  TransitionActor,
} from '@/server/modules/shipments/shipment-state-machine';
import { extractTrackingNumber } from '@/server/modules/shipments/tracking-number.util';

export enum ScanContext {
  /** Only identify the parcel; no event. */
  IDENTIFY = 'IDENTIFY',
  PICKUP = 'PICKUP',
  HUB_ARRIVAL = 'HUB_ARRIVAL',
  HUB_DEPARTURE = 'HUB_DEPARTURE',
  /** Courier loads the parcel for delivery (tour must be in progress). */
  LOAD = 'LOAD',
  /** At the door: never completes the delivery by itself — a proof is required. */
  DELIVERY = 'DELIVERY',
  RETURN = 'RETURN',
}

export class ScanDto {
  @ApiProperty({ description: 'Raw QR/barcode payload, or a typed tracking number.' })
  @IsString()
  @MaxLength(300)
  code: string;

  @ApiProperty({ enum: ScanContext }) @IsEnum(ScanContext) context: ScanContext;

  @ApiPropertyOptional({ format: 'uuid', description: 'Required for hub arrival.' })
  @IsOptional()
  @IsUUID()
  agencyId?: string;

  @ApiPropertyOptional({ description: 'Required when starting a return.' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;

  @ApiProperty({ description: 'Client-generated key; a replay is reported as ALREADY_PROCESSED.' })
  @IsString()
  @Length(8, 80)
  idempotencyKey: string;

  @ApiPropertyOptional({ description: 'When the scan happened (offline queue).' })
  @IsOptional()
  @IsDateString()
  occurredAt?: string;

  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number;
}

export type ScanResult = 'ACCEPTED' | 'ALREADY_PROCESSED' | 'PROOF_REQUIRED' | 'IDENTIFIED';

/** Scans older than this are refused: an offline queue should never hold them that long. */
const MAX_OFFLINE_AGE_MS = 72 * 3600_000;

@Injectable()
export class ScansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycle: ShipmentLifecycleService,
    private readonly assignment: AssignmentService,
    private readonly courierContext: CourierContextService
  ) {}

  async scan(dto: ScanDto, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const trackingNumber = extractTrackingNumber(dto.code);
    if (!trackingNumber) {
      throw new BadRequestException(
        t('logistics.scans.invalidCode', 'This code is not a valid parcel code')
      );
    }
    const occurredAt = this.parseOccurredAt(dto.occurredAt);
    const isStaff = user.permissions.includes(LogisticsPermission.SHIPMENTS_TRANSITION);
    const courier = isStaff ? null : await this.courierContext.requireCourier(user);
    const actor: TransitionActor = isStaff ? 'OPS' : 'COURIER';

    let result: ScanResult = 'ACCEPTED';
    const shipmentId = await this.lifecycle.run(async (tx, batch) => {
      const shipment = await tx.shipment.findFirst({
        where: { tenantId, trackingNumber },
        select: {
          id: true,
          tenantId: true,
          status: true,
          version: true,
          assignedCourierId: true,
          currentTourId: true,
          originAgencyId: true,
          destinationAgencyId: true,
          recipient: { select: { city: true } },
        },
      });
      // Unknown and other-tenant parcels look the same to the caller.
      if (!shipment) throw new NotFoundException(t('logistics.scans.unknown', 'Unknown parcel'));
      if (courier && shipment.assignedCourierId !== courier.id) {
        throw new ForbiddenException(
          t('logistics.scans.notAssigned', 'This parcel is not assigned to you'),
          'NOT_ASSIGNED'
        );
      }
      if (await this.lifecycle.findReplay(tx, tenantId, dto.idempotencyKey)) {
        result = 'ALREADY_PROCESSED';
        return shipment.id;
      }

      const { recipient, ...state } = shipment;
      const plan = await this.plan(dto, state, isStaff, tenantId);
      if (plan.kind !== 'transition') {
        result = plan.kind;
        return shipment.id;
      }
      if (state.status === plan.to) {
        result = 'ALREADY_PROCESSED';
        return shipment.id;
      }
      if (dto.context === ScanContext.LOAD)
        await this.assertTourInProgress(tx, state.currentTourId);

      const leavesCourier =
        COURIER_STATUSES.includes(state.status) && !COURIER_STATUSES.includes(plan.to);
      if (leavesCourier) await this.assignment.closePendingStops(tx, state.id, null);
      await this.lifecycle.transition(tx, batch, {
        shipment: state,
        to: plan.to,
        actor,
        actorUserId: user.id,
        source: EventSource.SCAN,
        reason: dto.reason,
        occurredAt,
        agencyId: plan.agency?.id ?? null,
        city:
          plan.agency?.city ??
          (plan.to === ShipmentStatus.OUT_FOR_DELIVERY ? recipient.city : null),
        latitude: dto.latitude,
        longitude: dto.longitude,
        idempotencyKey: dto.idempotencyKey,
        metadata: { scanContext: dto.context },
        data: leavesCourier ? { assignedCourierId: null, currentTourId: null } : undefined,
      });
      return shipment.id;
    });

    const shipment = await this.prisma.shipment.findUniqueOrThrow({
      where: { id: shipmentId },
      select: { id: true, trackingNumber: true, status: true, currentTourId: true },
    });
    return { result, shipment };
  }

  private async plan(
    dto: ScanDto,
    s: {
      status: ShipmentStatus;
      originAgencyId: string | null;
      destinationAgencyId: string | null;
    },
    isStaff: boolean,
    tenantId: string
  ): Promise<
    | { kind: 'transition'; to: ShipmentStatus; agency?: { id: string; city: string } | null }
    | { kind: 'IDENTIFIED' | 'PROOF_REQUIRED' }
  > {
    const staffOnly = () => {
      if (!isStaff) {
        throw new ForbiddenException(
          t('logistics.scans.contextForbidden', 'You cannot perform this kind of scan'),
          'SCAN_CONTEXT_FORBIDDEN'
        );
      }
    };
    switch (dto.context) {
      case ScanContext.IDENTIFY:
        return { kind: 'IDENTIFIED' };
      case ScanContext.PICKUP:
        return { kind: 'transition', to: ShipmentStatus.PICKED_UP };
      case ScanContext.HUB_ARRIVAL: {
        staffOnly();
        if (!dto.agencyId) {
          throw new UnprocessableEntityException(
            t('logistics.scans.agencyRequired', 'Select the agency')
          );
        }
        const agency = await this.prisma.agency.findFirst({
          where: { id: dto.agencyId, tenantId, isActive: true },
          select: { id: true, city: true },
        });
        if (!agency)
          throw new NotFoundException(t('logistics.agencies.notFound', 'Agency not found'));
        const to =
          agency.id === s.destinationAgencyId
            ? ShipmentStatus.AT_DESTINATION_HUB
            : ShipmentStatus.AT_ORIGIN_HUB;
        return { kind: 'transition', to, agency };
      }
      case ScanContext.HUB_DEPARTURE:
        staffOnly();
        return { kind: 'transition', to: ShipmentStatus.IN_TRANSIT };
      case ScanContext.LOAD:
        if (isStaff) {
          throw new ForbiddenException(
            t('logistics.scans.courierOnly', 'Only the assigned courier can load the parcel'),
            'SCAN_CONTEXT_FORBIDDEN'
          );
        }
        return { kind: 'transition', to: ShipmentStatus.OUT_FOR_DELIVERY };
      case ScanContext.DELIVERY:
        if (s.status !== ShipmentStatus.OUT_FOR_DELIVERY) {
          throw new BusinessRuleException(
            t('logistics.scans.notOutForDelivery', 'The parcel is not out for delivery'),
            'INVALID_TRANSITION',
            HttpStatus.CONFLICT,
            { from: s.status, to: ShipmentStatus.DELIVERED }
          );
        }
        return { kind: 'PROOF_REQUIRED' };
      case ScanContext.RETURN:
        staffOnly();
        return {
          kind: 'transition',
          to:
            s.status === ShipmentStatus.RETURN_IN_PROGRESS
              ? ShipmentStatus.RETURNED_TO_SENDER
              : ShipmentStatus.RETURN_IN_PROGRESS,
        };
    }
  }

  private async assertTourInProgress(
    tx: Parameters<Parameters<ShipmentLifecycleService['run']>[0]>[0],
    tourId: string | null
  ) {
    const tour = tourId
      ? await tx.tour.findUnique({ where: { id: tourId }, select: { status: true } })
      : null;
    if (tour?.status !== TourStatus.IN_PROGRESS) {
      throw new BusinessRuleException(
        t('logistics.scans.tourNotStarted', 'Start the tour this parcel belongs to first'),
        'TOUR_NOT_STARTED'
      );
    }
  }

  private parseOccurredAt(value?: string): Date {
    if (!value) return new Date();
    const date = new Date(value);
    const now = Date.now();
    if (date.getTime() > now + 2 * 60_000 || date.getTime() < now - MAX_OFFLINE_AGE_MS) {
      throw new UnprocessableEntityException(
        t('logistics.events.invalidDate', 'The scan date is outside the accepted window')
      );
    }
    return date;
  }
}
