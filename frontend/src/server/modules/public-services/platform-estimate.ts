import { ServiceLevelName } from '@/server/modules/organizations/organization-settings';

/**
 * Indicative tariff of the platform, shown when no partner carrier serves a
 * route (or accepts the parcel's weight): the customer always sees a price,
 * computed from the distance between the two countries. It cannot be booked —
 * no carrier has committed to it.
 *
 * Price = (base + chargeable kg × (perKg + perKgPer1000Km × km / 1000))
 *   × (express ? expressMultiplier : 1) × (relay ? 1 − relayDiscountPct/100 : 1)
 */
export const PLATFORM_ESTIMATE = {
  currency: 'EUR',
  base: 6.9,
  perKg: 1.2,
  perKgPer1000Km: 0.6,
  expressMultiplier: 1.8,
  relayDiscountPct: 15,
  /** Transit days: a fixed handling time plus one day per this many km. */
  handlingDays: 2,
  kmPerDay: 800,
} as const;

export interface EstimateOffer {
  service: ServiceLevelName;
  price: number;
  currency: string;
  estimatedDays: number;
  chargeableKg: number;
}

export function estimatePrice(kg: number, km: number, service: ServiceLevelName): number {
  const t = PLATFORM_ESTIMATE;
  // Same rounding as the carriers' tariffs: up to the next half kilogram.
  const billedKg = Math.ceil(kg * 2) / 2;
  let price = t.base + billedKg * (t.perKg + (t.perKgPer1000Km * km) / 1000);
  if (service === 'EXPRESS') price *= t.expressMultiplier;
  if (service === 'RELAY') price *= 1 - t.relayDiscountPct / 100;
  return Math.round(price * 100) / 100;
}

export function estimateDays(km: number, service: ServiceLevelName): number {
  const standard = PLATFORM_ESTIMATE.handlingDays + Math.ceil(km / PLATFORM_ESTIMATE.kmPerDay);
  return service === 'EXPRESS' ? Math.max(1, Math.ceil(standard / 2)) : standard;
}
