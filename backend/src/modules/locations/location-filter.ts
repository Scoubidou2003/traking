/**
 * Pure helpers for incoming GPS fixes (unit-tested, no I/O).
 *
 * A phone posts its fixes every ~10 s; when the courier stands still those
 * fixes are near-identical and only cost storage. A fix is kept when it moved
 * at least MIN_DISTANCE_M from the previous kept one, OR when MAX_SILENCE_MS
 * elapsed (a heartbeat that proves the device is still reporting).
 */

export const MIN_DISTANCE_M = 15;
export const MAX_SILENCE_MS = 5 * 60_000;
/** Fixes worse than this are useless on a city map and are dropped. */
export const MAX_ACCURACY_M = 500;

export interface Fix {
  latitude: number;
  longitude: number;
  accuracyM?: number | null;
  capturedAt: Date;
}

export function distanceMeters(
  a: Pick<Fix, 'latitude' | 'longitude'>,
  b: Pick<Fix, 'latitude' | 'longitude'>,
): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export interface FilterWindow {
  /** Fixes captured before this are rejected (tour start minus a small skew). */
  notBefore: Date;
  /** Fixes captured after this are rejected (server now plus clock skew). */
  notAfter: Date;
}

/**
 * Sort by capture time, drop out-of-window / inaccurate / redundant fixes.
 * `previous` is the last fix already stored for this courier.
 */
export function filterFixes<T extends Fix>(
  fixes: T[],
  previous: Fix | null,
  window: FilterWindow,
): { kept: T[]; ignored: number } {
  const sorted = [...fixes].sort((a, b) => a.capturedAt.getTime() - b.capturedAt.getTime());
  const kept: T[] = [];
  let last: Fix | null = previous;
  for (const fix of sorted) {
    const at = fix.capturedAt.getTime();
    if (Number.isNaN(at) || at < window.notBefore.getTime() || at > window.notAfter.getTime())
      continue;
    if (fix.accuracyM != null && fix.accuracyM > MAX_ACCURACY_M) continue;
    if (last) {
      if (at <= last.capturedAt.getTime()) continue;
      const moved = distanceMeters(last, fix) >= MIN_DISTANCE_M;
      const silent = at - last.capturedAt.getTime() >= MAX_SILENCE_MS;
      if (!moved && !silent) continue;
    }
    kept.push(fix);
    last = fix;
  }
  return { kept, ignored: fixes.length - kept.length };
}
