import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '../database/prisma.service';
import { LoggerService } from '../../common/logging/logger.service';
import {
  BusinessRuleException,
  NotFoundException,
} from '../../common/exceptions/custom-exceptions';
import { t } from '../../common/i18n/translate.util';
import {
  SHIPMENT_STATUS_CHANGED,
  type ShipmentStatusChangedEvent,
} from '../shipments/shipment-lifecycle.service';
import { GeocodingService } from './geocoding.service';

/** Do not retry an address that could not be found for this long. */
const RETRY_AFTER_MS = 30 * 60_000;
/** Addresses located per board refresh, to stay within the geocoder's fair use. */
const BATCH = 5;

/**
 * Puts parcels on the map: every parcel whose address has no coordinates
 * (old form, online booking, import…) is geocoded automatically when it is
 * created or changes status, and when the dispatch board shows it. An address
 * that cannot be found is placed by hand (`place`).
 */
@Injectable()
export class RecipientLocatorService {
  private readonly tried = new Map<string, number>();
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly geocoding: GeocodingService,
    private readonly logger: LoggerService,
    private readonly config: ConfigService,
  ) {}

  /** Off in automated tests (no outbound calls) and when AUTO_GEOCODING=false. */
  private get automatic() {
    return (
      this.config.get<string>('NODE_ENV') !== 'test' &&
      this.config.get<string>('AUTO_GEOCODING') !== 'false'
    );
  }

  @OnEvent(SHIPMENT_STATUS_CHANGED, { async: true, promisify: true })
  async onStatusChanged(e: ShipmentStatusChangedEvent) {
    if (e.fromStatus !== null || !this.automatic) return; // new parcels only
    await this.locate(e.tenantId, e.shipmentId).catch(() => undefined);
  }

  /** Fire-and-forget from the board: a few missing addresses at a time. */
  locateMissing(tenantId: string, shipmentIds: string[]) {
    if (!this.automatic || this.running || shipmentIds.length === 0) return;
    const now = Date.now();
    const todo = shipmentIds
      .filter((id) => now - (this.tried.get(id) ?? 0) > RETRY_AFTER_MS)
      .slice(0, BATCH);
    if (todo.length === 0) return;
    this.running = true;
    void (async () => {
      try {
        for (const id of todo) await this.locate(tenantId, id).catch(() => undefined);
      } finally {
        this.running = false;
      }
    })();
  }

  /** Geocodes the parcel's address if it has no position yet. */
  async locate(tenantId: string, shipmentId: string) {
    const shipment = await this.prisma.shipment.findFirst({
      where: { id: shipmentId, tenantId },
      select: {
        recipient: {
          select: {
            id: true,
            addressLine1: true,
            postalCode: true,
            city: true,
            countryCode: true,
            latitude: true,
            longitude: true,
          },
        },
      },
    });
    const r = shipment?.recipient;
    if (!r) return null;
    if (r.latitude != null && r.longitude != null) return [r.latitude, r.longitude] as const;
    this.tried.set(shipmentId, Date.now());
    if (this.tried.size > 5_000) this.tried.delete(this.tried.keys().next().value!);

    const query = [r.addressLine1, [r.postalCode, r.city].filter(Boolean).join(' ')]
      .filter(Boolean)
      .join(', ');
    const results = await this.geocoding.search(query, 'fr');
    // Same country, same postal code when both are known, and the same street:
    // a fuzzy match elsewhere in town would put the parcel at a wrong door.
    const wanted = streetWords(r.addressLine1);
    const match = results.find(
      (a) =>
        (!a.countryCode || a.countryCode === r.countryCode) &&
        (!r.postalCode || !a.postalCode || a.postalCode === r.postalCode) &&
        (wanted.length === 0 || streetWords(a.addressLine1).some((w) => wanted.includes(w))),
    );
    if (!match) {
      this.logger.log(`No position found for parcel ${shipmentId}`, 'RecipientLocatorService');
      return null;
    }
    await this.prisma.recipient.update({
      where: { id: r.id },
      data: { latitude: match.latitude, longitude: match.longitude },
    });
    return [match.latitude, match.longitude] as const;
  }

  /** Manual placement (pin dropped on the map), or a new automatic attempt. */
  async place(tenantId: string, shipmentId: string, at?: { latitude: number; longitude: number }) {
    const shipment = await this.prisma.shipment.findFirst({
      where: { id: shipmentId, tenantId },
      select: { recipientId: true },
    });
    if (!shipment) {
      throw new NotFoundException(t('logistics.shipments.notFound', 'Shipment not found'));
    }
    if (at) {
      await this.prisma.recipient.update({
        where: { id: shipment.recipientId },
        data: { latitude: at.latitude, longitude: at.longitude },
      });
      return { latitude: at.latitude, longitude: at.longitude };
    }
    this.tried.delete(shipmentId);
    const found = await this.locate(tenantId, shipmentId);
    if (!found) {
      throw new BusinessRuleException(
        t('logistics.geo.notFound', 'This address could not be found on the map'),
        'ADDRESS_NOT_FOUND',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    return { latitude: found[0], longitude: found[1] };
  }
}

const GENERIC = new Set([
  'rue',
  'avenue',
  'av',
  'bd',
  'boulevard',
  'place',
  'pl',
  'chemin',
  'allee',
  'impasse',
  'quai',
  'cours',
  'route',
  'rte',
  'square',
  'passage',
  'montee',
  'street',
  'road',
  'des',
  'del',
  'les',
  'aux',
  'sur',
  'sous',
  'the',
  'and',
  'bis',
  'ter',
  'saint',
  'sainte',
]);

/** Significant words of a street line: lowercase, no accents, no numbers or generic words. */
function streetWords(line: string): string[] {
  return line
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 3 && !GENERIC.has(w));
}
