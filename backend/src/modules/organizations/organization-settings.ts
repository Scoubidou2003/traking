import { Prisma } from '@prisma/client';

/**
 * Business settings stored in `tenants.settings` (JSON). The shape is owned by
 * this file: reads always go through `resolveOrganizationSettings`, which
 * applies the defaults, so a tenant created before a setting existed still
 * gets a coherent value.
 */

/**
 * What a courier must capture before a parcel can be marked DELIVERED.
 * Default SIGNATURE_OR_PHOTO: a bare "it's delivered" click is never enough.
 */
export const PROOF_POLICIES = [
  'NONE',
  'SIGNATURE',
  'PHOTO',
  'SIGNATURE_OR_PHOTO',
  'SIGNATURE_AND_PHOTO',
] as const;
export type ProofPolicy = (typeof PROOF_POLICIES)[number];

export interface OrganizationSettings {
  proofPolicy: ProofPolicy;
  /** Recipient's name typed by the courier at hand-over. */
  requireRecipientName: boolean;
  notifications: {
    email: boolean;
    sms: boolean;
  };
  /** Days GPS fixes are kept before purge (bounded by the platform maximum). */
  locationRetentionDays: number;
  /** Tracking-number prefix (2-6 letters). */
  trackingPrefix: string;
  /** Online booking from the public site ("Envoyer un colis"). */
  publicBooking: PublicBookingSettings;
  /**
   * Live map on the public tracking page. false: anyone with the tracking
   * number sees it; true: the postal code / phone check is required first.
   */
  liveTrackingRequiresCode: boolean;
}

/**
 * Tariff used to quote online customers. Amounts are in the organization's
 * currency, major units (e.g. 4.9 EUR, 2500 XAF). Price =
 *   (base + perKg × chargeable kg) × (express ? expressMultiplier : 1)
 *   × (relay ? 1 − relayDiscountPct/100 : 1)
 * with chargeable kg = max(real weight, L×W×H / 5000).
 */
export interface PublicBookingSettings {
  enabled: boolean;
  /** ISO countries the company collects from and delivers to. */
  servedCountries: string[];
  standardDays: number;
  expressDays: number;
  base: number;
  perKg: number;
  expressMultiplier: number;
  relayDiscountPct: number;
  /** Heaviest parcel accepted online. */
  maxWeightKg: number;
}

const DEFAULT_PUBLIC_BOOKING: PublicBookingSettings = {
  enabled: false,
  servedCountries: [],
  standardDays: 3,
  expressDays: 1,
  base: 4.9,
  perKg: 1.2,
  expressMultiplier: 1.8,
  relayDiscountPct: 15,
  maxWeightKg: 30,
};

export const DEFAULT_ORGANIZATION_SETTINGS: OrganizationSettings = {
  proofPolicy: 'SIGNATURE_OR_PHOTO',
  requireRecipientName: true,
  notifications: { email: true, sms: false },
  locationRetentionDays: 30,
  trackingPrefix: 'HXT',
  publicBooking: DEFAULT_PUBLIC_BOOKING,
  liveTrackingRequiresCode: false,
};

export const MAX_LOCATION_RETENTION_DAYS = 365;

export function resolveOrganizationSettings(
  raw: Prisma.JsonValue | null | undefined,
): OrganizationSettings {
  const s = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<
    string,
    unknown
  >;
  const n = (
    s.notifications && typeof s.notifications === 'object' ? s.notifications : {}
  ) as Record<string, unknown>;
  const d = DEFAULT_ORGANIZATION_SETTINGS;
  const pb = (
    s.publicBooking && typeof s.publicBooking === 'object' ? s.publicBooking : {}
  ) as Record<string, unknown>;
  const num = (v: unknown, fallback: number, min: number, max: number) => {
    const x = Number(v);
    return Number.isFinite(x) && x >= min && x <= max ? x : fallback;
  };
  const dp = DEFAULT_PUBLIC_BOOKING;
  const retention = Number(s.locationRetentionDays);
  return {
    proofPolicy: PROOF_POLICIES.includes(s.proofPolicy as ProofPolicy)
      ? (s.proofPolicy as ProofPolicy)
      : d.proofPolicy,
    requireRecipientName:
      typeof s.requireRecipientName === 'boolean' ? s.requireRecipientName : d.requireRecipientName,
    notifications: {
      email: typeof n.email === 'boolean' ? n.email : d.notifications.email,
      sms: typeof n.sms === 'boolean' ? n.sms : d.notifications.sms,
    },
    locationRetentionDays:
      Number.isInteger(retention) && retention >= 1 && retention <= MAX_LOCATION_RETENTION_DAYS
        ? retention
        : d.locationRetentionDays,
    trackingPrefix:
      typeof s.trackingPrefix === 'string' && /^[A-Z]{2,6}$/.test(s.trackingPrefix)
        ? s.trackingPrefix
        : d.trackingPrefix,
    publicBooking: {
      enabled: typeof pb.enabled === 'boolean' ? pb.enabled : dp.enabled,
      servedCountries: Array.isArray(pb.servedCountries)
        ? pb.servedCountries.filter(
            (c): c is string => typeof c === 'string' && /^[A-Z]{2}$/.test(c),
          )
        : dp.servedCountries,
      standardDays: num(pb.standardDays, dp.standardDays, 0, 60),
      expressDays: num(pb.expressDays, dp.expressDays, 0, 30),
      base: num(pb.base, dp.base, 0, 1_000_000),
      perKg: num(pb.perKg, dp.perKg, 0, 1_000_000),
      expressMultiplier: num(pb.expressMultiplier, dp.expressMultiplier, 1, 10),
      relayDiscountPct: num(pb.relayDiscountPct, dp.relayDiscountPct, 0, 90),
      maxWeightKg: num(pb.maxWeightKg, dp.maxWeightKg, 0.1, 1000),
    },
    liveTrackingRequiresCode:
      typeof s.liveTrackingRequiresCode === 'boolean'
        ? s.liveTrackingRequiresCode
        : d.liveTrackingRequiresCode,
  };
}

/** Which proofs are missing for a policy, given what the courier captured. */
export function missingProofs(
  policy: ProofPolicy,
  has: { signature: boolean; photo: boolean },
): Array<'signature' | 'photo' | 'signatureOrPhoto'> {
  switch (policy) {
    case 'NONE':
      return [];
    case 'SIGNATURE':
      return has.signature ? [] : ['signature'];
    case 'PHOTO':
      return has.photo ? [] : ['photo'];
    case 'SIGNATURE_OR_PHOTO':
      return has.signature || has.photo ? [] : ['signatureOrPhoto'];
    case 'SIGNATURE_AND_PHOTO':
      return [
        ...(has.signature ? [] : ['signature' as const]),
        ...(has.photo ? [] : ['photo' as const]),
      ];
  }
}

export type ServiceLevelName = 'STANDARD' | 'EXPRESS' | 'RELAY';

/** Volumetric divisor (cm³ per kg) used by most parcel carriers. */
export const VOLUMETRIC_DIVISOR = 5000;

export function chargeableKg(
  weightKg: number,
  dims?: { l?: number; w?: number; h?: number },
): number {
  const volumetric =
    dims?.l && dims?.w && dims?.h ? (dims.l * dims.w * dims.h) / VOLUMETRIC_DIVISOR : 0;
  return Math.max(weightKg, volumetric);
}

/** Quoted price in major units, rounded to 2 decimals. */
export function quotePrice(
  tariff: PublicBookingSettings,
  kg: number,
  service: ServiceLevelName,
): number {
  let price = tariff.base + (tariff.perKg * Math.ceil(kg * 2)) / 2;
  if (service === 'EXPRESS') price *= tariff.expressMultiplier;
  if (service === 'RELAY') price *= 1 - tariff.relayDiscountPct / 100;
  return Math.round(price * 100) / 100;
}
