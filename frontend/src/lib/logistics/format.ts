import { AxiosError } from 'axios';
import type { ShipmentStatus, TourStatus } from '@/types/logistics';

export interface ApiErrorInfo {
  status: number;
  /** Machine-readable code from the API (e.g. NOT_ASSIGNED, PROOF_MISSING). */
  code: string | null;
  message: string;
  /** No response at all: offline, DNS, CORS, server down. */
  isNetwork: boolean;
  details?: Record<string, unknown>;
}

export function apiError(error: unknown): ApiErrorInfo {
  if (error instanceof AxiosError) {
    if (!error.response) {
      return { status: 0, code: 'NETWORK', message: error.message, isNetwork: true };
    }
    const data = (error.response.data ?? {}) as Record<string, unknown>;
    const errors = data.errors as Record<string, string[]> | undefined;
    const fieldMsg = errors ? Object.values(errors).flat()[0] : undefined;
    return {
      status: error.response.status,
      code: typeof data.errorCode === 'string' ? data.errorCode : null,
      message: fieldMsg ?? (typeof data.message === 'string' ? data.message : error.message),
      isNetwork: false,
      details: data.details as Record<string, unknown> | undefined,
    };
  }
  return {
    status: 0,
    code: null,
    message: error instanceof Error ? error.message : String(error),
    isNetwork: false,
  };
}

/** Dates are stored in UTC; they are shown in the organization's (or the browser's) zone. */
export function formatDateTime(
  value: string | null | undefined,
  locale: string,
  timeZone?: string
): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    ...(timeZone && { timeZone }),
  }).format(new Date(value));
}

export function formatDate(
  value: string | null | undefined,
  locale: string,
  timeZone?: string
): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    dateStyle: 'medium',
    ...(timeZone && { timeZone }),
  }).format(new Date(value));
}

export function formatRelative(seconds: number, locale: string): string {
  const rtf = new Intl.RelativeTimeFormat(locale === 'en' ? 'en' : 'fr', { numeric: 'auto' });
  if (seconds < 60) return rtf.format(-Math.round(seconds), 'second');
  if (seconds < 3600) return rtf.format(-Math.round(seconds / 60), 'minute');
  if (seconds < 86_400) return rtf.format(-Math.round(seconds / 3600), 'hour');
  return rtf.format(-Math.round(seconds / 86_400), 'day');
}

export function formatPercent(value: number | null, locale: string): string {
  if (value === null) return '—';
  return new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    style: 'percent',
    maximumFractionDigits: 1,
  }).format(value);
}

export function formatNumber(value: number, locale: string): string {
  return new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR').format(value);
}

/** Local calendar date (YYYY-MM-DD) — for <input type="date"> defaults. */
export function todayIso(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export type Tone = 'neutral' | 'info' | 'progress' | 'success' | 'warning' | 'danger';

/** One colour per meaning, used by every status badge in the app. */
export const SHIPMENT_TONE: Record<ShipmentStatus, Tone> = {
  CREATED: 'neutral',
  PICKUP_PENDING: 'neutral',
  PICKED_UP: 'info',
  AT_ORIGIN_HUB: 'info',
  IN_TRANSIT: 'info',
  AT_DESTINATION_HUB: 'info',
  ASSIGNED_TO_COURIER: 'progress',
  OUT_FOR_DELIVERY: 'progress',
  DELIVERY_ATTEMPTED: 'warning',
  DELIVERY_FAILED: 'danger',
  DELIVERED: 'success',
  RETURN_IN_PROGRESS: 'warning',
  RETURNED_TO_SENDER: 'neutral',
  CANCELLED: 'neutral',
  ON_HOLD: 'warning',
};

export const TOUR_TONE: Record<TourStatus, Tone> = {
  PLANNED: 'neutral',
  READY: 'info',
  IN_PROGRESS: 'progress',
  PAUSED: 'warning',
  COMPLETED: 'success',
  CANCELLED: 'neutral',
};

export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function fullName(p: {
  firstName?: string | null;
  lastName?: string | null;
  email?: string;
}): string {
  return [p.firstName, p.lastName].filter(Boolean).join(' ') || p.email || '—';
}

/** Opens turn-by-turn navigation in the phone's map app (no API key, nothing sent by us). */
export function navigationUrl(r: {
  latitude?: number | null;
  longitude?: number | null;
  addressLine1: string;
  postalCode?: string | null;
  city: string;
}): string {
  const destination =
    r.latitude != null && r.longitude != null
      ? `${r.latitude},${r.longitude}`
      : [r.addressLine1, r.postalCode, r.city].filter(Boolean).join(' ');
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
