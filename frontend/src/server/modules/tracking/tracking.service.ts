import { Injectable } from '@/server/core/nest';
import { ServiceLevel, ShipmentEventType, ShipmentStatus } from '@prisma/client';
import { PrismaService } from '@/server/db/prisma';
import { NotFoundException } from '@/server/http/exceptions';
import { t } from '@/server/i18n/translate';
import {
  isWellFormedTrackingNumber,
  normalizeTrackingNumber,
} from '@/server/modules/shipments/tracking-number.util';

/** An agency as the public sees it: a counter people can go to. */
const publicPlace = {
  name: true,
  addressLine1: true,
  postalCode: true,
  city: true,
  countryCode: true,
  latitude: true,
  longitude: true,
} as const;

function place(a: {
  name: string;
  addressLine1: string | null;
  postalCode: string | null;
  city: string;
  countryCode: string;
  latitude: number | null;
  longitude: number | null;
}) {
  return {
    name: a.name,
    addressLine1: a.addressLine1,
    postalCode: a.postalCode,
    city: a.city,
    countryCode: a.countryCode,
    latitude: a.latitude,
    longitude: a.longitude,
  };
}

/**
 * Public tracking. Anyone holding a tracking number sees the journey — and
 * nothing more: the departure agency and the arrival point (the collection
 * point's address for a RELAY parcel, which the recipient must go to; only the
 * town for a home delivery). Deliberately excluded: recipient name/address/phone/email,
 * courier identity and GPS, internal notes and reasons, proofs of delivery,
 * company-private data. A malformed number is rejected before any DB hit and
 * unknown numbers answer the same 404, so the endpoint cannot be used to
 * enumerate parcels (plus the per-IP throttle below).
 */
@Injectable()
export class TrackingService {
  constructor(private readonly prisma: PrismaService) {}

  async lookup(raw: string) {
    const trackingNumber = normalizeTrackingNumber(raw);
    const notFound = () =>
      new NotFoundException(t('logistics.tracking.notFound', 'No parcel matches this number'));
    if (!isWellFormedTrackingNumber(trackingNumber)) throw notFound();

    const shipment = await this.prisma.shipment.findUnique({
      where: { trackingNumber },
      select: {
        trackingNumber: true,
        status: true,
        createdAt: true,
        pickedUpAt: true,
        deliveredAt: true,
        estimatedDeliveryAt: true,
        tenant: { select: { name: true, isActive: true, timezone: true } },
        serviceLevel: true,
        originAgency: { select: publicPlace },
        destinationAgency: { select: publicPlace },
        recipient: { select: { city: true, countryCode: true } },
        events: {
          where: { isPublic: true, type: ShipmentEventType.STATUS_CHANGE },
          orderBy: [{ occurredAt: 'asc' }, { recordedAt: 'asc' }],
          select: {
            toStatus: true,
            occurredAt: true,
            city: true,
            agency: { select: { city: true } },
          },
        },
      },
    });
    if (!shipment || !shipment.tenant.isActive) throw notFound();
    const relay =
      shipment.serviceLevel === ServiceLevel.RELAY ? shipment.destinationAgency : null;

    return {
      trackingNumber: shipment.trackingNumber,
      status: shipment.status,
      carrier: shipment.tenant.name,
      timezone: shipment.tenant.timezone,
      origin: shipment.originAgency ? place(shipment.originAgency) : null,
      destination: relay
        ? { kind: 'RELAY' as const, ...place(relay) }
        : {
            kind: 'HOME' as const,
            city: shipment.recipient.city,
            countryCode: shipment.recipient.countryCode,
          },
      createdAt: shipment.createdAt,
      pickedUpAt: shipment.pickedUpAt,
      deliveredAt: shipment.status === ShipmentStatus.DELIVERED ? shipment.deliveredAt : null,
      // Only a date someone actually committed to; never a computed guess.
      estimatedDeliveryAt: shipment.estimatedDeliveryAt,
      events: shipment.events.map(e => ({
        status: e.toStatus,
        occurredAt: e.occurredAt,
        city: e.agency?.city ?? e.city ?? null,
      })),
    };
  }
}
