import { Controller, Get, Header, Injectable, Module, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ShipmentEventType, ShipmentStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { Public } from '../../common/decorators/public.decorator';
import { NotFoundException } from '../../common/exceptions/custom-exceptions';
import { t } from '../../common/i18n/translate.util';
import {
  isWellFormedTrackingNumber,
  normalizeTrackingNumber,
} from '../shipments/tracking-number.util';

/**
 * Public tracking. Anyone holding a tracking number sees the journey — and
 * nothing more. Deliberately excluded: recipient name/address/phone/email,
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
        originAgency: { select: { city: true, countryCode: true } },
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

    return {
      trackingNumber: shipment.trackingNumber,
      status: shipment.status,
      carrier: shipment.tenant.name,
      timezone: shipment.tenant.timezone,
      origin: shipment.originAgency
        ? { city: shipment.originAgency.city, countryCode: shipment.originAgency.countryCode }
        : null,
      destination: { city: shipment.recipient.city, countryCode: shipment.recipient.countryCode },
      createdAt: shipment.createdAt,
      pickedUpAt: shipment.pickedUpAt,
      deliveredAt: shipment.status === ShipmentStatus.DELIVERED ? shipment.deliveredAt : null,
      // Only a date someone actually committed to; never a computed guess.
      estimatedDeliveryAt: shipment.estimatedDeliveryAt,
      events: shipment.events.map((e) => ({
        status: e.toStatus,
        occurredAt: e.occurredAt,
        city: e.agency?.city ?? e.city ?? null,
      })),
    };
  }
}

@ApiTags('Public tracking')
@Controller('tracking')
export class TrackingController {
  constructor(private readonly service: TrackingService) {}

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get(':trackingNumber')
  @Header('Cache-Control', 'no-store')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  @ApiOperation({ summary: 'Public parcel tracking (no personal data)' })
  lookup(@Param('trackingNumber') trackingNumber: string) {
    return this.service.lookup(trackingNumber.slice(0, 40));
  }
}

@Module({
  controllers: [TrackingController],
  providers: [TrackingService],
})
export class TrackingModule {}
