import { kv } from '@/server/core/kv';
import { HttpStatus, Injectable } from '@/server/core/nest';
import { ConfigService } from '@/server/config';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import {
  ContactKind,
  DeliveryRequestType,
  EventSource,
  ShipmentEventType,
  ShipmentStatus,
} from '@prisma/client';
import { PrismaService } from '@/server/db/prisma';
import { EmailService } from '@/server/modules/email/email.service';
import { LoggerService } from '@/server/logging/logger';
import { maskEmail } from '@/server/logging/redact';
import {
  BadRequestException,
  BusinessRuleException,
  NotFoundException,
  UnprocessableEntityException,
} from '@/server/http/exceptions';
import { t } from '@/server/i18n/translate';
import {
  chargeableKg,
  quotePrice,
  resolveOrganizationSettings,
  ServiceLevelName,
} from '@/server/modules/organizations/organization-settings';
import { isTerminal } from '@/server/modules/shipments/shipment-state-machine';
import { routeDistanceKm } from '@/server/modules/countries/countries.geo';
import {
  EstimateOffer,
  estimateDays,
  estimatePrice,
  PLATFORM_ESTIMATE,
} from '@/server/modules/public-services/platform-estimate';
import { arrivalAt, motionOf } from '@/server/modules/locations/arrival';
import { TrailService } from '@/server/modules/locations/trail.service';
import {
  isWellFormedTrackingNumber,
  normalizeTrackingNumber,
} from '@/server/modules/shipments/tracking-number.util';
import {
  ContactDto,
  DeliveryRequestDto,
  PointsQueryDto,
  QuoteQueryDto,
  SERVICES,
} from '@/server/modules/public-services/dto/public-services.dto';

const TOKEN_TTL_SECONDS = 30 * 60;
/** Trail shown to the recipient: the last hour of the tour at most. */
const TRAIL_MINUTES = 60;
const TRAIL_MAX_POINTS = 500;
const MAX_FAILED_VERIFICATIONS = 8;
const MAX_REQUESTS_PER_PARCEL = 10;
const MAX_INSTRUCTIONS_CHARS = 2000;
const FAILED_WINDOW_MS = 60 * 60_000;

/** Labels of the contact-form email (read by the platform team, in French). */
const CONTACT_KIND_LABEL: Record<ContactKind, string> = {
  SUPPORT: 'Question / support',
  BUSINESS: 'Demande de compte entreprise',
  CLAIM: 'Réclamation colis',
};

export interface Offer {
  carrierId: string;
  carrierName: string;
  service: ServiceLevelName;
  price: number;
  currency: string;
  estimatedDays: number;
  chargeableKg: number;
}

/**
 * Public, unauthenticated services of the marketing site: quotes, carrier and
 * agency directory, contact form, and the recipient's "manage my delivery".
 *
 * Only companies that opted in to online booking appear here, and only their
 * business data (name, agencies) — never parcel or personal data.
 */
/** ~500 m grid: shows the neighbourhood, not the door. */
const BLUR_DEG = 0.005;
/** The real address is within this distance of the blurred point (half a grid diagonal). */
const BLUR_AREA_RADIUS_M = 400;
function blur(p: { latitude: number; longitude: number }) {
  const snap = (v: number) => Math.round(v / BLUR_DEG) * BLUR_DEG;
  return {
    latitude: Number(snap(p.latitude).toFixed(4)),
    longitude: Number(snap(p.longitude).toFixed(4)),
  };
}

/** A person takes longer than this to fill the contact form. */
const MIN_FILL_MS = 2500;

@Injectable()
export class PublicServicesService {
  // Failed recipient verifications per shipment are kept in the shared store
  // (see verifyRecipient): combined with the per-IP throttle they cap guessing
  // of the 4-digit code.
  private readonly secret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly trails: TrailService,
    private readonly config: ConfigService,
    private readonly email: EmailService,
    private readonly logger: LoggerService
  ) {
    this.secret = `recipient:${config.get<string>('jwt.secret') ?? ''}`;
  }

  // --- Carriers, quotes, points -------------------------------------------------

  private async bookableTenants() {
    const tenants = await this.prisma.tenant.findMany({
      where: { isActive: true, deletedAt: null },
      select: { id: true, name: true, settings: true, defaultCurrency: true, countryCode: true },
    });
    return tenants
      .map(tn => ({ ...tn, booking: resolveOrganizationSettings(tn.settings).publicBooking }))
      .filter(tn => tn.booking.enabled);
  }

  async carriers() {
    const list = await this.bookableTenants();
    return list.map(tn => ({
      id: tn.id,
      name: tn.name,
      servedCountries: tn.booking.servedCountries,
      currency: tn.defaultCurrency,
    }));
  }

  /**
   * Bookable offers of the partner carriers serving the route. When there is
   * none, `estimates` holds the platform's indicative, distance-based prices
   * so the customer always sees a price (they cannot be booked).
   */
  async quote(q: QuoteQueryDto): Promise<{
    chargeableKg: number;
    distanceKm: number | null;
    offers: Offer[];
    estimates: EstimateOffer[];
  }> {
    const kg = chargeableKg(q.weightKg, { l: q.lengthCm, w: q.widthCm, h: q.heightCm });
    const roundedKg = Math.round(kg * 100) / 100;
    const distanceKm = routeDistanceKm(q.fromCountry, q.toCountry);
    const offers: Offer[] = [];
    for (const tn of await this.bookableTenants()) {
      const served = tn.booking.servedCountries;
      if (!served.includes(q.fromCountry) || !served.includes(q.toCountry)) continue;
      if (kg > tn.booking.maxWeightKg) continue;
      for (const service of SERVICES) {
        offers.push({
          carrierId: tn.id,
          carrierName: tn.name,
          service,
          price: quotePrice(tn.booking, kg, service),
          currency: tn.defaultCurrency,
          estimatedDays: service === 'EXPRESS' ? tn.booking.expressDays : tn.booking.standardDays,
          chargeableKg: roundedKg,
        });
      }
    }
    offers.sort((a, b) => a.price - b.price);
    const estimates: EstimateOffer[] =
      offers.length === 0 && distanceKm != null
        ? SERVICES.map(service => ({
            service,
            price: estimatePrice(kg, distanceKm, service),
            currency: PLATFORM_ESTIMATE.currency,
            estimatedDays: estimateDays(distanceKm, service),
            chargeableKg: roundedKg,
          })).sort((a, b) => a.price - b.price)
        : [];
    return { chargeableKg: roundedKg, distanceKm, offers, estimates };
  }

  /** Agencies of bookable carriers: drop-off and collection points. */
  async points(q: PointsQueryDto, carrierId?: string) {
    const tenants = (await this.bookableTenants()).filter(tn => !carrierId || tn.id === carrierId);
    if (tenants.length === 0) return [];
    const search = q.q?.trim();
    const agencies = await this.prisma.agency.findMany({
      where: {
        tenantId: { in: tenants.map(tn => tn.id) },
        isActive: true,
        ...(q.country && { countryCode: q.country }),
        ...(search && {
          OR: [
            { city: { contains: search, mode: 'insensitive' } },
            { postalCode: { startsWith: search } },
            { name: { contains: search, mode: 'insensitive' } },
          ],
        }),
      },
      orderBy: [{ city: 'asc' }, { name: 'asc' }],
      take: 200,
      select: {
        id: true,
        tenantId: true,
        name: true,
        code: true,
        addressLine1: true,
        city: true,
        postalCode: true,
        countryCode: true,
        latitude: true,
        longitude: true,
        phone: true,
      },
    });
    const names = new Map(tenants.map(tn => [tn.id, tn.name]));
    return agencies.map(({ tenantId, ...a }) => ({
      ...a,
      carrierId: tenantId,
      carrierName: names.get(tenantId),
    }));
  }

  // --- Contact ---------------------------------------------------------------------

  async contact(dto: ContactDto) {
    // Spam robots fill every field, including the one people cannot see, and
    // send in a split second. They get the usual answer, so they learn nothing,
    // but nothing is saved or forwarded.
    if (dto.website?.trim() || (dto.fillMs != null && dto.fillMs < MIN_FILL_MS)) {
      this.logger.warn(
        `Contact message from ${maskEmail(dto.email)} dropped as spam (${dto.website?.trim() ? 'hidden field filled' : `sent after ${dto.fillMs} ms`})`,
        'PublicServicesService'
      );
      return { reference: randomBytes(4).toString('hex').toUpperCase(), createdAt: new Date() };
    }
    // A business account request must say who to call back and for which company:
    // the platform team uses both to check the request before opening the space.
    if (dto.kind === ContactKind.BUSINESS && (!dto.phone || !dto.company?.trim())) {
      throw new BadRequestException(
        t(
          'logistics.requests.businessDetailsRequired',
          'A business account request needs a phone number and a company name'
        )
      );
    }
    let tenantId: string | null = null;
    let carrier: string | null = null;
    const trackingNumber = dto.trackingNumber ? normalizeTrackingNumber(dto.trackingNumber) : null;
    if (trackingNumber && isWellFormedTrackingNumber(trackingNumber)) {
      // A claim about a parcel is routed to the carrier that owns it.
      const shipment = await this.prisma.shipment.findUnique({
        where: { trackingNumber },
        select: { tenantId: true, tenant: { select: { name: true } } },
      });
      tenantId = shipment?.tenantId ?? null;
      carrier = shipment?.tenant.name ?? null;
    }
    const row = await this.prisma.contactRequest.create({
      data: {
        kind: dto.kind,
        tenantId,
        trackingNumber,
        name: dto.name.trim(),
        email: dto.email.trim().toLowerCase(),
        phone: dto.phone,
        company: dto.company?.trim(),
        subject: dto.subject.trim(),
        message: dto.message.trim(),
      },
      select: {
        id: true,
        kind: true,
        name: true,
        email: true,
        phone: true,
        company: true,
        subject: true,
        message: true,
        createdAt: true,
      },
    });
    const reference = row.id.slice(0, 8).toUpperCase();
    // Not awaited: the message is already saved, the sender should not wait
    // for (or fail because of) the mail server.
    void this.forwardToInbox({ ...row, trackingNumber, carrier, reference });
    // The reference is the only thing returned: no hint about the parcel or carrier.
    return { reference, createdAt: row.createdAt };
  }

  /** Emails a contact-form message to the platform team's inbox, if one is set. */
  private async forwardToInbox(m: {
    kind: ContactKind;
    name: string;
    email: string;
    phone: string | null;
    company: string | null;
    subject: string;
    message: string;
    trackingNumber: string | null;
    carrier: string | null;
    reference: string;
    createdAt: Date;
  }): Promise<void> {
    const inbox = this.config.get<string>('email.contactInbox');
    if (!inbox) return;
    const kindLabel = CONTACT_KIND_LABEL[m.kind];
    // One line: the subject is the sender's text and goes into a mail header.
    const subject = m.subject.replace(/\s+/g, ' ').slice(0, 150);
    const res = await this.email.sendEmail({
      to: inbox,
      replyTo: m.email,
      subject: `[HexaTrace] ${kindLabel} : ${subject}`,
      template: 'contact-request',
      context: {
        brand: this.config.get<string>('BRAND_NAME', 'HexaTrace'),
        kindLabel,
        subject,
        name: m.name,
        email: m.email,
        phone: m.phone,
        company: m.company,
        trackingNumber: m.trackingNumber,
        carrier: m.carrier,
        reference: m.reference,
        // UTC: the team may work from any time zone.
        receivedAt: `${m.createdAt.toISOString().slice(0, 16).replace('T', ' ')} UTC`,
        message: m.message,
      },
      text: [
        `${kindLabel} — ${subject}`,
        `De : ${m.name} <${m.email}>${m.phone ? ` · ${m.phone}` : ''}`,
        m.company ? `Entreprise : ${m.company}` : null,
        m.trackingNumber ? `Numéro de suivi : ${m.trackingNumber}` : null,
        `Référence : ${m.reference}`,
        '',
        m.message,
      ]
        .filter(line => line !== null)
        .join('\n'),
    });
    if (!res.success) {
      this.logger.warn(
        `Contact message ${m.reference} not emailed to ${maskEmail(inbox)}: ${res.error ?? 'unknown error'}`,
        'PublicServicesService'
      );
    }
  }

  // --- Recipient: manage my delivery -----------------------------------------------

  /**
   * The recipient proves they are concerned with the last 4 digits of the
   * phone number on file — or, only when there is no phone, the postal code.
   * Returns a 30-minute token scoped to this one parcel.
   */
  async verifyRecipient(rawNumber: string, code: string) {
    const shipment = await this.loadByNumber(rawNumber);
    const key = shipment.id;
    const now = Date.now();
    // Shared by every server instance (server/core/kv): the cap must hold
    // whichever instance answers.
    const failuresKey = `recipient-failures:${key}`;
    const recent = ((await kv().get<number[]>(failuresKey)) ?? []).filter(
      at => now - at < FAILED_WINDOW_MS
    );
    if (recent.length >= MAX_FAILED_VERIFICATIONS) {
      throw new BusinessRuleException(
        t('logistics.recipientSpace.tooManyAttempts', 'Too many attempts. Try again later.'),
        'TOO_MANY_ATTEMPTS',
        HttpStatus.TOO_MANY_REQUESTS
      );
    }
    const given = code.replace(/\s+/g, '').toUpperCase();
    const postal = shipment.recipient.postalCode?.replace(/\s+/g, '').toUpperCase();
    const phoneTail = shipment.recipient.phone?.replace(/\D/g, '').slice(-4);
    // The postal code is guessable from the city: when a phone number is on
    // file, only its last 4 digits prove the identity.
    const ok = phoneTail ? given === phoneTail : !!postal && given === postal;
    if (!ok) {
      await kv().set(failuresKey, [...recent, now], FAILED_WINDOW_MS);
      throw new UnprocessableEntityException(
        t('logistics.recipientSpace.badCode', 'This code does not match the parcel')
      );
    }
    await kv().del(failuresKey);
    return { token: this.sign(shipment.id), expiresInSeconds: TOKEN_TTL_SECONDS };
  }

  /** What the verified recipient may do: options and their earlier requests. */
  async recipientOptions(rawNumber: string, token: string) {
    const shipment = await this.loadByNumber(rawNumber);
    this.assertToken(token, shipment.id);
    const [agencies, requests] = await Promise.all([
      this.prisma.agency.findMany({
        where: { tenantId: shipment.tenantId, isActive: true },
        select: { id: true, name: true, city: true, addressLine1: true, postalCode: true },
        orderBy: { city: 'asc' },
      }),
      this.prisma.deliveryRequest.findMany({
        where: { shipmentId: shipment.id },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          type: true,
          requestedDate: true,
          instructions: true,
          status: true,
          createdAt: true,
          agency: { select: { name: true, city: true } },
        },
      }),
    ]);
    return {
      trackingNumber: shipment.trackingNumber,
      status: shipment.status,
      closed: isTerminal(shipment.status),
      // Only what the recipient already knows about themselves.
      recipient: { name: shipment.recipient.name, city: shipment.recipient.city },
      agencies,
      requests,
    };
  }

  async createDeliveryRequest(rawNumber: string, dto: DeliveryRequestDto) {
    const shipment = await this.loadByNumber(rawNumber);
    this.assertToken(dto.token, shipment.id);
    if (isTerminal(shipment.status) || shipment.status === 'OUT_FOR_DELIVERY') {
      throw new BusinessRuleException(
        t('logistics.recipientSpace.tooLate', 'This parcel can no longer be changed'),
        'REQUEST_TOO_LATE'
      );
    }
    if (dto.type === DeliveryRequestType.RESCHEDULE) {
      const day = dto.requestedDate ? new Date(dto.requestedDate.slice(0, 10)) : null;
      const tomorrow = new Date(new Date().toISOString().slice(0, 10));
      tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
      const limit = new Date(tomorrow.getTime() + 30 * 86_400_000);
      if (!day || day < tomorrow || day > limit) {
        throw new UnprocessableEntityException(
          t(
            'logistics.recipientSpace.badDate',
            'Choose a day between tomorrow and 30 days from now'
          )
        );
      }
    }
    if (dto.type === DeliveryRequestType.HOLD_AT_AGENCY) {
      const agency = dto.agencyId
        ? await this.prisma.agency.findFirst({
            where: { id: dto.agencyId, tenantId: shipment.tenantId, isActive: true },
            select: { id: true },
          })
        : null;
      if (!agency)
        throw new NotFoundException(t('logistics.agencies.notFound', 'Agency not found'));
    }
    if (dto.type === DeliveryRequestType.INSTRUCTIONS && !dto.instructions?.trim()) {
      throw new UnprocessableEntityException(
        t('logistics.recipientSpace.instructionsRequired', 'Write your instructions')
      );
    }
    // Bounded: a parcel takes a handful of requests, and the courier's notes
    // cannot grow without limit.
    const existing = await this.prisma.deliveryRequest.count({
      where: { shipmentId: shipment.id },
    });
    const notesTooLong =
      dto.type === DeliveryRequestType.INSTRUCTIONS &&
      (shipment.deliveryInstructions?.length ?? 0) + dto.instructions!.trim().length >
        MAX_INSTRUCTIONS_CHARS;
    if (existing >= MAX_REQUESTS_PER_PARCEL || notesTooLong) {
      throw new BusinessRuleException(
        t('logistics.recipientSpace.tooManyRequests', 'Please contact the carrier directly.'),
        'TOO_MANY_REQUESTS',
        HttpStatus.TOO_MANY_REQUESTS
      );
    }

    const request = await this.prisma.$transaction(async tx => {
      const created = await tx.deliveryRequest.create({
        data: {
          tenantId: shipment.tenantId,
          shipmentId: shipment.id,
          type: dto.type,
          requestedDate: dto.requestedDate ? new Date(dto.requestedDate.slice(0, 10)) : null,
          agencyId: dto.type === DeliveryRequestType.HOLD_AT_AGENCY ? dto.agencyId : null,
          instructions: dto.instructions?.trim() || null,
        },
        select: { id: true, type: true, status: true, createdAt: true },
      });
      // Access instructions are useful to the courier immediately.
      if (dto.type === DeliveryRequestType.INSTRUCTIONS) {
        const note = dto.instructions!.trim();
        await tx.shipment.update({
          where: { id: shipment.id },
          data: {
            deliveryInstructions: shipment.deliveryInstructions
              ? `${shipment.deliveryInstructions}\n${t('logistics.recipientSpace.fromRecipient', 'Recipient')}: ${note}`
              : note,
          },
        });
      }
      await tx.shipmentEvent.create({
        data: {
          tenantId: shipment.tenantId,
          shipmentId: shipment.id,
          type: ShipmentEventType.NOTE,
          occurredAt: new Date(),
          source: EventSource.WEB,
          isPublic: false,
          description: `Recipient request: ${dto.type}`,
          metadata: { deliveryRequestId: created.id, type: dto.type },
        },
      });
      return created;
    });
    return request;
  }

  /**
   * Live view of the delivery for the VERIFIED recipient (same token as the
   * "manage my delivery" flow): courier position, recent trail, moving or
   * stopped, stops left before this parcel. Only while the parcel is out for
   * delivery on a tour in progress with location sharing on — never before,
   * never after. The courier is not named.
   */
  async liveDelivery(rawNumber: string, token?: string) {
    const shipment = await this.loadByNumber(rawNumber);
    // Anyone holding the label number may watch the parcel come, but only the
    // verified recipient sees exact places: without the token the home address
    // is blurred to ~500 m and the trail starts at the courier's last delivery
    // (so other customers' doors are never revealed).
    const verified = !!token;
    if (token) this.assertToken(token, shipment.id);
    else if (resolveOrganizationSettings(shipment.tenant.settings).liveTrackingRequiresCode) {
      throw new BusinessRuleException(
        t(
          'logistics.recipientSpace.verificationRequired',
          'Please verify that you are the recipient'
        ),
        'VERIFICATION_REQUIRED',
        HttpStatus.UNAUTHORIZED
      );
    }
    const exact =
      shipment.recipient.latitude != null && shipment.recipient.longitude != null
        ? { latitude: shipment.recipient.latitude, longitude: shipment.recipient.longitude }
        : null;
    // A collection-point parcel arrives at a public counter: shown exactly, to
    // everyone, with its name (the recipient has to find it).
    const relay = shipment.serviceLevel === 'RELAY' ? shipment.destinationAgency : null;
    // Unverified viewers get an area (a circle around the blurred point that
    // contains the address), never a pin that would look like the door.
    const destination = relay
      ? relay.latitude != null && relay.longitude != null
        ? {
            latitude: relay.latitude,
            longitude: relay.longitude,
            relay: { name: relay.name, city: relay.city },
          }
        : null
      : exact && !verified
        ? { ...blur(exact), approximate: true, radiusM: BLUR_AREA_RADIUS_M }
        : exact;
    const place = (
      a: { city: string; latitude: number | null; longitude: number | null } | null
    ) =>
      a && a.latitude != null && a.longitude != null
        ? { city: a.city, latitude: a.latitude, longitude: a.longitude }
        : null;
    // Where the parcel is on its journey, for the map shown before the courier leaves.
    const journey = {
      origin: place(shipment.originAgency),
      hub: place(shipment.destinationAgency),
      stage: journeyStage(shipment.status),
    };
    const base = { status: shipment.status, destination, journey };

    if (shipment.status !== 'OUT_FOR_DELIVERY' || !shipment.currentTourId) {
      return { ...base, available: false as const, reason: 'NOT_OUT_FOR_DELIVERY' as const };
    }
    const tour = await this.prisma.tour.findUnique({
      where: { id: shipment.currentTourId },
      select: { id: true, status: true, trackingActive: true, startedAt: true },
    });
    if (!tour || tour.status !== 'IN_PROGRESS' || !tour.trackingActive) {
      return { ...base, available: false as const, reason: 'TRACKING_PAUSED' as const };
    }

    // Unverified viewers: no trail before the courier's last completed stop.
    const lastDone = verified
      ? null
      : await this.prisma.tourStop.findFirst({
          where: { tourId: tour.id, completedAt: { not: null } },
          orderBy: { completedAt: 'desc' },
          select: { completedAt: true },
        });
    const since = new Date(
      Math.max(
        Date.now() - TRAIL_MINUTES * 60_000,
        tour.startedAt?.getTime() ?? 0,
        lastDone?.completedAt?.getTime() ?? 0
      )
    );
    const [fixes, myStop] = await Promise.all([
      // The most recent fixes (newest first, put back in order below): a busy
      // hour can hold more than the cap, and the live position is the last one.
      this.prisma.courierLocation.findMany({
        where: { tourId: tour.id, capturedAt: { gte: since } },
        orderBy: { capturedAt: 'desc' },
        take: TRAIL_MAX_POINTS,
        select: {
          latitude: true,
          longitude: true,
          accuracyM: true,
          speedMps: true,
          capturedAt: true,
        },
      }),
      this.prisma.tourStop.findFirst({
        where: { tourId: tour.id, shipmentId: shipment.id, status: 'PENDING' },
        select: { sequence: true },
      }),
    ]);
    const stopsBefore = myStop
      ? await this.prisma.tourStop.count({
          where: { tourId: tour.id, status: 'PENDING', sequence: { lt: myStop.sequence } },
        })
      : null;

    fixes.reverse();
    const last = fixes[fixes.length - 1];
    if (!last) return { ...base, available: false as const, reason: 'NO_POSITION_YET' as const };

    const { motion, stoppedForSeconds, ageSeconds } = motionOf(fixes, Date.now());
    // Same rule as the company's dispatch board (arrivalAt): both screens agree.
    // A collection-point parcel is heading for the counter, not the home.
    const target = relay ? destination : exact;
    const here = target ? arrivalAt(fixes, target, stopsBefore === 0) : null;

    return {
      ...base,
      available: true as const,
      position: {
        latitude: last.latitude,
        longitude: last.longitude,
        accuracyM: last.accuracyM,
        capturedAt: last.capturedAt,
        ageSeconds,
      },
      motion,
      stoppedForSeconds,
      // Long gaps follow the roads instead of crossing the houses.
      trail: this.trails.onRoads(fixes.map(f => [f.latitude, f.longitude] as [number, number])),
      stopsBefore,
      arrival: here?.arrival ?? null,
      // From the exact address, rounded to 10 m so it cannot pinpoint the home.
      distanceToDestinationM: here ? Math.round(here.distanceM / 10) * 10 : null,
    };
  }

  // --- helpers ------------------------------------------------------------------------

  private async loadByNumber(raw: string) {
    const trackingNumber = normalizeTrackingNumber(raw);
    const notFound = () =>
      new NotFoundException(t('logistics.tracking.notFound', 'No parcel matches this number'));
    if (!isWellFormedTrackingNumber(trackingNumber)) throw notFound();
    const shipment = await this.prisma.shipment.findUnique({
      where: { trackingNumber },
      select: {
        id: true,
        tenantId: true,
        trackingNumber: true,
        status: true,
        deliveryInstructions: true,
        currentTourId: true,
        serviceLevel: true,
        tenant: { select: { isActive: true, settings: true } },
        originAgency: { select: { city: true, latitude: true, longitude: true } },
        destinationAgency: { select: { name: true, city: true, latitude: true, longitude: true } },
        recipient: {
          select: {
            name: true,
            city: true,
            postalCode: true,
            phone: true,
            anonymizedAt: true,
            latitude: true,
            longitude: true,
          },
        },
      },
    });
    if (!shipment || !shipment.tenant.isActive || shipment.recipient.anonymizedAt) throw notFound();
    return shipment;
  }

  private sign(shipmentId: string): string {
    const payload = Buffer.from(
      JSON.stringify({ s: shipmentId, e: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS })
    ).toString('base64url');
    return `${payload}.${createHmac('sha256', this.secret).update(payload).digest('base64url')}`;
  }

  private assertToken(token: string, shipmentId: string) {
    const fail = () =>
      new BusinessRuleException(
        t('logistics.recipientSpace.expired', 'Please verify again'),
        'RECIPIENT_TOKEN_INVALID',
        HttpStatus.UNAUTHORIZED
      );
    const [payload, signature] = token.split('.');
    if (!payload || !signature) throw fail();
    const expected = Buffer.from(
      createHmac('sha256', this.secret).update(payload).digest('base64url')
    );
    const given = Buffer.from(signature);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) throw fail();
    try {
      const { s, e } = JSON.parse(Buffer.from(payload, 'base64url').toString()) as {
        s: string;
        e: number;
      };
      if (s !== shipmentId || e < Date.now() / 1000) throw fail();
    } catch {
      throw fail();
    }
  }
}

/** Journey stage shown on the public map before / after the live part. */
export type JourneyStage = 'SENDER' | 'ORIGIN' | 'TRANSIT' | 'HUB' | 'COURIER' | 'DONE';

function journeyStage(status: ShipmentStatus): JourneyStage {
  switch (status) {
    case 'CREATED':
    case 'PICKUP_PENDING':
    case 'PICKED_UP':
      return 'SENDER';
    case 'AT_ORIGIN_HUB':
      return 'ORIGIN';
    case 'IN_TRANSIT':
      return 'TRANSIT';
    case 'OUT_FOR_DELIVERY':
      return 'COURIER';
    case 'DELIVERED':
    case 'RETURNED_TO_SENDER':
    case 'CANCELLED':
      return 'DONE';
    default:
      return 'HUB';
  }
}
