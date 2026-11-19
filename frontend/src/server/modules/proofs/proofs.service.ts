import { HttpStatus, Inject, Injectable } from '@/server/core/nest';
import { ApiProperty, ApiPropertyOptional } from '@/server/openapi/decorators';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { randomUUID } from 'crypto';
import {
  DeliveryOutcome,
  EventSource,
  ShipmentStatus,
  TourStatus,
  TourStopStatus,
} from '@prisma/client';
import { PrismaService } from '@/server/db/prisma';
import { AuditService } from '@/server/modules/audit/audit.service';
import { LoggerService } from '@/server/logging/logger';
import { RequestUser } from '@/server/common/authz/types';
import { requireTenantId } from '@/server/common/authz/tenant-context';
import {
  BusinessRuleException,
  ForbiddenException,
  NotFoundException,
  PayloadTooLargeException,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from '@/server/http/exceptions';
import { t } from '@/server/i18n/translate';
import { STORAGE_PROVIDER, type StorageProvider } from '@/server/modules/storage/storage.types';
import { ShipmentLifecycleService } from '@/server/modules/shipments/shipment-lifecycle.service';
import { CourierContextService } from '@/server/modules/shipments/courier-context.service';
import {
  missingProofs,
  resolveOrganizationSettings,
} from '@/server/modules/organizations/organization-settings';
import {
  IMAGE_EXTENSION,
  IMAGE_MIME,
  ImageKind,
  sniffImage,
} from '@/server/modules/proofs/file-signature.util';

export const MAX_SIGNATURE_BYTES = 512 * 1024;
export const MAX_PHOTO_BYTES = 6 * 1024 * 1024;
const DOWNLOAD_TTL_SECONDS = 300;

export class CreateProofDto {
  @ApiProperty({ enum: DeliveryOutcome }) @IsEnum(DeliveryOutcome) outcome: DeliveryOutcome;

  @ApiPropertyOptional({ description: 'Name of the person who received the parcel.' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  recipientName?: string;

  @ApiPropertyOptional({ description: 'Required for ATTEMPTED / FAILED.' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) comment?: string;

  @ApiProperty({ description: 'Client-generated key; a replay returns the original proof.' })
  @IsString()
  @Length(8, 80)
  idempotencyKey: string;

  @ApiPropertyOptional({ description: 'Hand-over time on the device.' })
  @IsOptional()
  @IsDateString()
  occurredAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) accuracyM?: number;
}

export interface ProofFiles {
  signature?: Express.Multer.File;
  photo?: Express.Multer.File;
}

const OUTCOME_STATUS: Record<DeliveryOutcome, ShipmentStatus> = {
  DELIVERED: ShipmentStatus.DELIVERED,
  ATTEMPTED: ShipmentStatus.DELIVERY_ATTEMPTED,
  FAILED: ShipmentStatus.DELIVERY_FAILED,
};

/**
 * Proof of delivery. The ONLY path to DELIVERED: the server checks that the
 * caller is the assigned courier, that the tour is running, that the parcel is
 * out for delivery, and that the organization's proof policy is satisfied.
 * Files go to private storage under server-generated keys and are only ever
 * handed out as short-lived signed URLs to `proofs:read` holders (audited).
 */
@Injectable()
export class ProofsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycle: ShipmentLifecycleService,
    private readonly courierContext: CourierContextService,
    private readonly audit: AuditService,
    private readonly logger: LoggerService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider
  ) {}

  async create(shipmentId: string, dto: CreateProofDto, files: ProofFiles, user: RequestUser) {
    const courier = await this.courierContext.requireCourier(user);
    const tenantId = courier.tenantId;

    const replay = await this.prisma.deliveryProof.findUnique({
      where: { tenantId_idempotencyKey: { tenantId, idempotencyKey: dto.idempotencyKey } },
    });
    if (replay) {
      if (replay.shipmentId !== shipmentId) {
        throw new UnprocessableEntityException(
          t('logistics.proofs.keyReused', 'This idempotency key was used for another parcel')
        );
      }
      return { proof: this.project(replay), replayed: true };
    }

    const shipment = await this.prisma.shipment.findFirst({
      where: { id: shipmentId, tenantId },
      select: {
        id: true,
        tenantId: true,
        status: true,
        version: true,
        assignedCourierId: true,
        currentTourId: true,
        recipient: { select: { city: true } },
        currentTour: { select: { id: true, status: true } },
      },
    });
    if (!shipment)
      throw new NotFoundException(t('logistics.shipments.notFound', 'Shipment not found'));
    if (shipment.assignedCourierId !== courier.id) {
      throw new ForbiddenException(
        t('logistics.scans.notAssigned', 'This parcel is not assigned to you'),
        'NOT_ASSIGNED'
      );
    }
    if (shipment.status !== ShipmentStatus.OUT_FOR_DELIVERY) {
      throw new BusinessRuleException(
        t('logistics.proofs.notOutForDelivery', 'The parcel must be out for delivery'),
        shipment.status === ShipmentStatus.DELIVERED ? 'ALREADY_DELIVERED' : 'INVALID_TRANSITION',
        HttpStatus.CONFLICT,
        { from: shipment.status }
      );
    }
    if (shipment.currentTour?.status !== TourStatus.IN_PROGRESS) {
      throw new BusinessRuleException(
        t('logistics.proofs.tourNotInProgress', 'Resume your tour before recording a delivery'),
        'TOUR_NOT_IN_PROGRESS'
      );
    }

    const signature = files.signature
      ? this.checkImage(files.signature, MAX_SIGNATURE_BYTES, ['png'])
      : null;
    const photo = files.photo
      ? this.checkImage(files.photo, MAX_PHOTO_BYTES, ['jpeg', 'png', 'webp'])
      : null;

    if (dto.outcome === DeliveryOutcome.DELIVERED) {
      const tenant = await this.prisma.tenant.findUniqueOrThrow({
        where: { id: tenantId },
        select: { settings: true },
      });
      const settings = resolveOrganizationSettings(tenant.settings);
      const missing: string[] = missingProofs(settings.proofPolicy, {
        signature: !!signature,
        photo: !!photo,
      });
      if (settings.requireRecipientName && !dto.recipientName?.trim())
        missing.push('recipientName');
      if (missing.length > 0) {
        throw new BusinessRuleException(
          t('logistics.proofs.missing', 'Some proofs required by your company are missing'),
          'PROOF_MISSING',
          HttpStatus.UNPROCESSABLE_ENTITY,
          { missing, policy: settings.proofPolicy }
        );
      }
    } else if (!dto.reason?.trim()) {
      throw new BusinessRuleException(
        t('logistics.proofs.reasonRequired', 'Give the reason the delivery did not happen'),
        'REASON_REQUIRED',
        HttpStatus.UNPROCESSABLE_ENTITY
      );
    }

    const occurredAt = this.parseOccurredAt(dto.occurredAt);
    const prefix = `tenants/${tenantId}/proofs/${shipment.id}`;
    const uploaded: string[] = [];
    const upload = async (img: { kind: ImageKind; body: Buffer }, label: string) => {
      const key = `${prefix}/${label}-${randomUUID()}.${IMAGE_EXTENSION[img.kind]}`;
      await this.storage.put({ key, body: img.body, mimeType: IMAGE_MIME[img.kind] });
      uploaded.push(key);
      return key;
    };

    try {
      const signatureKey = signature ? await upload(signature, 'signature') : null;
      const photoKey = photo ? await upload(photo, 'photo') : null;
      const tourId = shipment.currentTourId;
      const state = {
        id: shipment.id,
        tenantId: shipment.tenantId,
        status: shipment.status,
        version: shipment.version,
      };

      const proof = await this.lifecycle.run(async (tx, batch) => {
        const created = await tx.deliveryProof.create({
          data: {
            tenantId,
            shipmentId: shipment.id,
            tourId,
            courierId: courier.id,
            outcome: dto.outcome,
            recipientName: dto.recipientName?.trim() || null,
            signatureKey,
            photoKey,
            comment: dto.comment,
            reason: dto.reason,
            latitude: dto.latitude,
            longitude: dto.longitude,
            accuracyM: dto.accuracyM,
            occurredAt,
            idempotencyKey: dto.idempotencyKey,
          },
        });
        await this.lifecycle.transition(tx, batch, {
          shipment: state,
          to: OUTCOME_STATUS[dto.outcome],
          actor: dto.outcome === DeliveryOutcome.DELIVERED ? 'SYSTEM' : 'COURIER',
          actorUserId: user.id,
          source: EventSource.COURIER_APP,
          reason: dto.reason,
          occurredAt,
          city: shipment.recipient.city,
          latitude: dto.latitude,
          longitude: dto.longitude,
          metadata: { proofId: created.id, tourId },
        });
        if (tourId && dto.outcome !== DeliveryOutcome.ATTEMPTED) {
          await tx.tourStop.updateMany({
            where: { tourId, shipmentId: shipment.id, status: TourStopStatus.PENDING },
            data: {
              status:
                dto.outcome === DeliveryOutcome.DELIVERED
                  ? TourStopStatus.DELIVERED
                  : TourStopStatus.FAILED,
              completedAt: occurredAt,
            },
          });
        }
        return created;
      });
      return { proof: this.project(proof), replayed: false };
    } catch (err) {
      // Never leave orphan files behind a rolled-back proof.
      await Promise.all(uploaded.map(key => this.storage.remove(key).catch(() => undefined)));
      throw err;
    }
  }

  async list(shipmentId: string, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const shipment = await this.prisma.shipment.findFirst({
      where: { id: shipmentId, tenantId },
      select: { id: true },
    });
    if (!shipment)
      throw new NotFoundException(t('logistics.shipments.notFound', 'Shipment not found'));
    const proofs = await this.prisma.deliveryProof.findMany({
      where: { shipmentId, tenantId },
      orderBy: { recordedAt: 'desc' },
      include: { courier: { select: { displayName: true } } },
    });
    const sign = (key: string | null) =>
      key
        ? this.storage.getDownloadUrl(key, { expiresIn: DOWNLOAD_TTL_SECONDS })
        : Promise.resolve(null);
    const result = await Promise.all(
      proofs.map(async p => ({
        ...this.project(p),
        courierName: p.courier.displayName,
        signatureUrl: await sign(p.signatureKey),
        photoUrl: await sign(p.photoKey),
        urlsExpireInSeconds: DOWNLOAD_TTL_SECONDS,
      }))
    );
    void this.audit.log({
      action: 'PROOF_VIEWED',
      actorUserId: user.id,
      actorEmail: user.email,
      resource: 'shipments',
      resourceId: shipmentId,
      metadata: { proofs: proofs.length },
    });
    return result;
  }

  private project(p: {
    id: string;
    shipmentId: string;
    outcome: DeliveryOutcome;
    recipientName: string | null;
    signatureKey: string | null;
    photoKey: string | null;
    comment: string | null;
    reason: string | null;
    latitude: number | null;
    longitude: number | null;
    accuracyM: number | null;
    occurredAt: Date;
    recordedAt: Date;
  }) {
    return {
      id: p.id,
      shipmentId: p.shipmentId,
      outcome: p.outcome,
      recipientName: p.recipientName,
      hasSignature: !!p.signatureKey,
      hasPhoto: !!p.photoKey,
      comment: p.comment,
      reason: p.reason,
      latitude: p.latitude,
      longitude: p.longitude,
      accuracyM: p.accuracyM,
      occurredAt: p.occurredAt,
      recordedAt: p.recordedAt,
    };
  }

  private checkImage(file: Express.Multer.File, maxBytes: number, allowed: ImageKind[]) {
    if (file.size > maxBytes) {
      throw new PayloadTooLargeException(t('logistics.proofs.tooLarge', 'The image is too large'));
    }
    const kind = sniffImage(file.buffer);
    if (!kind || !allowed.includes(kind)) {
      this.logger.warn(
        `Rejected proof upload with unrecognised content (${file.size} bytes)`,
        'ProofsService'
      );
      throw new UnsupportedMediaTypeException(
        t('logistics.proofs.badImage', 'Unsupported image format')
      );
    }
    return { kind, body: file.buffer };
  }

  private parseOccurredAt(value?: string): Date {
    if (!value) return new Date();
    const date = new Date(value);
    if (date.getTime() > Date.now() + 2 * 60_000 || date.getTime() < Date.now() - 24 * 3600_000) {
      throw new UnprocessableEntityException(
        t('logistics.events.invalidDate', 'The date is outside the accepted window')
      );
    }
    return date;
  }
}
