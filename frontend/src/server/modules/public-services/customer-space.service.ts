import { HttpStatus, Injectable } from '@/server/core/nest';
import { EventSource, Prisma, ServiceLevel, ShipmentStatus } from '@prisma/client';
import * as QRCode from 'qrcode';
import { ConfigService } from '@/server/config';
import { PrismaService } from '@/server/db/prisma';
import { RequestUser } from '@/server/common/authz/types';
import {
  BusinessRuleException,
  NotFoundException,
  UnprocessableEntityException,
} from '@/server/http/exceptions';
import { t } from '@/server/i18n/translate';
import { ShipmentsService } from '@/server/modules/shipments/shipments.service';
import { ShipmentLifecycleService } from '@/server/modules/shipments/shipment-lifecycle.service';
import {
  chargeableKg,
  quotePrice,
  resolveOrganizationSettings,
} from '@/server/modules/organizations/organization-settings';
import { CreateBookingDto } from '@/server/modules/public-services/dto/public-services.dto';

const MY_SHIPMENT_SELECT = {
  id: true,
  trackingNumber: true,
  status: true,
  serviceLevel: true,
  bookingSource: true,
  quotedPriceMinor: true,
  currency: true,
  pickupRequested: true,
  createdAt: true,
  deliveredAt: true,
  estimatedDeliveryAt: true,
  weightGrams: true,
  description: true,
  tenant: { select: { id: true, name: true } },
  recipient: { select: { name: true, city: true, countryCode: true } },
  originAgency: { select: { name: true, city: true, addressLine1: true } },
  destinationAgency: { select: { name: true, city: true, addressLine1: true } },
} satisfies Prisma.ShipmentSelect;

/**
 * Space of a self-registered customer. Their parcels live in the carriers'
 * tenants; the link is a Customer row with `userId` = the account, so a
 * customer only ever reaches shipments where they are the shipper.
 */
@Injectable()
export class CustomerSpaceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shipments: ShipmentsService,
    private readonly lifecycle: ShipmentLifecycleService,
    private readonly config: ConfigService
  ) {}

  listMine(user: RequestUser) {
    return this.prisma.shipment.findMany({
      where: { customer: { userId: user.id } },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: MY_SHIPMENT_SELECT,
    });
  }

  async findMine(id: string, user: RequestUser) {
    const shipment = await this.prisma.shipment.findFirst({
      where: { id, customer: { userId: user.id } },
      select: {
        ...MY_SHIPMENT_SELECT,
        recipient: {
          select: {
            name: true,
            addressLine1: true,
            addressLine2: true,
            city: true,
            postalCode: true,
            countryCode: true,
          },
        },
        events: {
          where: { isPublic: true, type: 'STATUS_CHANGE' },
          orderBy: { occurredAt: 'asc' },
          select: { toStatus: true, occurredAt: true, city: true },
        },
      },
    });
    if (!shipment)
      throw new NotFoundException(t('logistics.shipments.notFound', 'Shipment not found'));
    return shipment;
  }

  async qrSvg(id: string, user: RequestUser) {
    const s = await this.findMine(id, user);
    const base = this.config
      .get<string>('app.frontendUrl', 'http://localhost:3010')
      .replace(/\/$/, '');
    return QRCode.toString(`${base}/track/${s.trackingNumber}`, { type: 'svg', margin: 1 });
  }

  async book(dto: CreateBookingDto, user: RequestUser) {
    const tenant = await this.prisma.tenant.findFirst({
      where: { id: dto.carrierId, isActive: true, deletedAt: null },
    });
    const booking = tenant ? resolveOrganizationSettings(tenant.settings).publicBooking : null;
    if (!tenant || !booking?.enabled) {
      throw new NotFoundException(
        t('logistics.booking.carrierUnavailable', 'This carrier does not accept online bookings')
      );
    }
    const served = booking.servedCountries;
    if (!served.includes(dto.fromCountry) || !served.includes(dto.recipient.countryCode)) {
      throw new BusinessRuleException(
        t('logistics.booking.notServed', 'This carrier does not serve these countries'),
        'ROUTE_NOT_SERVED',
        HttpStatus.UNPROCESSABLE_ENTITY
      );
    }
    const kg = chargeableKg(dto.parcel.weightKg, {
      l: dto.parcel.lengthCm,
      w: dto.parcel.widthCm,
      h: dto.parcel.heightCm,
    });
    if (kg > booking.maxWeightKg) {
      throw new BusinessRuleException(
        t('logistics.booking.tooHeavy', 'This parcel exceeds the weight accepted online'),
        'TOO_HEAVY',
        HttpStatus.UNPROCESSABLE_ENTITY
      );
    }
    if (!dto.dropoffAgencyId === !dto.pickup) {
      throw new UnprocessableEntityException(
        t('logistics.booking.handoverChoice', 'Choose either a drop-off point or a pickup address')
      );
    }
    const agencyIds = [dto.dropoffAgencyId, dto.relayAgencyId].filter((x): x is string => !!x);
    const agencies = await this.prisma.agency.findMany({
      where: { id: { in: agencyIds }, tenantId: tenant.id, isActive: true },
      select: { id: true },
    });
    if (agencies.length !== new Set(agencyIds).size) {
      throw new NotFoundException(t('logistics.agencies.notFound', 'Agency not found'));
    }
    if (dto.service === 'RELAY' && !dto.relayAgencyId) {
      throw new UnprocessableEntityException(
        t('logistics.booking.relayRequired', 'Choose the collection point')
      );
    }

    const account = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      include: { profile: true },
    });
    const name =
      [account.profile?.firstName, account.profile?.lastName].filter(Boolean).join(' ') ||
      account.email;
    // One shipper record per (carrier, customer account).
    const customer = await this.prisma.customer.upsert({
      where: { tenantId_userId: { tenantId: tenant.id, userId: user.id } },
      create: {
        tenantId: tenant.id,
        userId: user.id,
        name,
        email: account.email,
        phone: dto.pickup?.phone ?? account.profile?.phone ?? undefined,
        countryCode: dto.fromCountry,
        reference: `WEB-${user.id.slice(0, 8).toUpperCase()}`,
      },
      update: { name, ...(dto.pickup?.phone && { phone: dto.pickup.phone }) },
    });

    const price = quotePrice(booking, kg, dto.service);
    const id = await this.shipments.createInTenant(
      tenant.id,
      user.id,
      {
        customerId: customer.id,
        recipient: dto.recipient,
        originAgencyId: dto.dropoffAgencyId,
        destinationAgencyId: dto.relayAgencyId,
        description: dto.parcel.description,
        weightGrams: Math.round(dto.parcel.weightKg * 1000),
        lengthCm: dto.parcel.lengthCm ? Math.round(dto.parcel.lengthCm) : undefined,
        widthCm: dto.parcel.widthCm ? Math.round(dto.parcel.widthCm) : undefined,
        heightCm: dto.parcel.heightCm ? Math.round(dto.parcel.heightCm) : undefined,
        deliveryInstructions:
          dto.service === 'RELAY'
            ? t('logistics.booking.relayNote', 'Collection point delivery')
            : undefined,
      },
      {
        serviceLevel: dto.service as ServiceLevel,
        quotedPriceMinor: Math.round(price * 100),
        currency: tenant.defaultCurrency,
        pickupAddress: dto.pickup ? (dto.pickup as unknown as Prisma.InputJsonValue) : null,
      }
    );
    return this.findMine(id, user);
  }

  /** A customer may cancel while the carrier has not taken the parcel yet. */
  async cancelMine(id: string, user: RequestUser) {
    await this.lifecycle.run(async (tx, batch) => {
      const s = await tx.shipment.findFirst({
        where: { id, customer: { userId: user.id } },
        select: { id: true, tenantId: true, status: true, version: true },
      });
      if (!s) throw new NotFoundException(t('logistics.shipments.notFound', 'Shipment not found'));
      if (s.status !== ShipmentStatus.CREATED && s.status !== ShipmentStatus.PICKUP_PENDING) {
        throw new BusinessRuleException(
          t(
            'logistics.booking.tooLateToCancel',
            'The carrier already has this parcel; contact support'
          ),
          'TOO_LATE_TO_CANCEL'
        );
      }
      await this.lifecycle.transition(tx, batch, {
        shipment: s,
        to: ShipmentStatus.CANCELLED,
        actor: 'SYSTEM',
        actorUserId: user.id,
        source: EventSource.WEB,
        reason: t('logistics.booking.cancelledByCustomer', 'Cancelled by the customer'),
      });
    });
    return this.findMine(id, user);
  }
}
