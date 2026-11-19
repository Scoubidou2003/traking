/**
 * Where a courier is with respect to an address — ONE rule, used by the
 * dispatch board, the recipient's tracking page and the demo drive, so the
 * company and the recipient never disagree (pure, unit-tested, no I/O).
 *
 * "At the door" needs two things: being close to the exact address AND having
 * stopped there (walking pace at most). A vehicle driving past the house at
 * 40 km/h is not "arrived".
 */
import { distanceMeters } from '@/server/modules/locations/location-filter';

/** Close enough to the address: parking on the street, short walk to the door. */
export const AT_DOOR_RADIUS_M = 50;
/** "About to arrive" for the next stop only. */
export const NEAR_RADIUS_M = 400;
/** Walking pace or slower (m/s). Above it, the courier is driving past. */
export const SETTLED_SPEED_MPS = 2.5;

export type Arrival = 'AT_DOOR' | 'NEAR' | 'ON_THE_WAY';

export interface ArrivalFix {
  latitude: number;
  longitude: number;
  speedMps?: number | null;
  capturedAt: Date;
}

/**
 * No fix for this long while at the address = the courier stayed there (a
 * moving phone sends a fix every 15 m).
 */
export const SETTLED_AFTER_SECONDS = 20;

/** Speed reported by the device, else measured between the last two fixes. */
function speedOf(fixes: ArrivalFix[]): number | null {
  const last = fixes[fixes.length - 1];
  if (last.speedMps != null) return last.speedMps;
  const previous = fixes[fixes.length - 2];
  if (!previous) return null;
  const dt = (last.capturedAt.getTime() - previous.capturedAt.getTime()) / 1000;
  return dt > 0 ? distanceMeters(previous, last) / dt : null;
}

/**
 * @param fixes recent fixes of the courier, oldest first (the last one is the
 *              current position).
 * @param isNext whether this address is the courier's next stop (only then can
 *               it be announced as "near").
 */
export function arrivalAt(
  fixes: ArrivalFix[],
  destination: { latitude: number; longitude: number },
  isNext: boolean,
  now = Date.now()
): { arrival: Arrival; distanceM: number } | null {
  const last = fixes[fixes.length - 1];
  if (!last) return null;
  const distanceM = distanceMeters(last, destination);
  if (distanceM <= AT_DOOR_RADIUS_M) {
    const speed = speedOf(fixes);
    const quietFor = (now - last.capturedAt.getTime()) / 1000;
    const settled =
      quietFor >= SETTLED_AFTER_SECONDS || (speed != null && speed <= SETTLED_SPEED_MPS);
    if (settled) return { arrival: 'AT_DOOR', distanceM };
  }
  if (isNext && distanceM <= NEAR_RADIUS_M) return { arrival: 'NEAR', distanceM };
  return { arrival: 'ON_THE_WAY', distanceM };
}

/** Still = has not left a STILL_RADIUS_M circle for STOPPED_AFTER_SECONDS. */
export const STILL_RADIUS_M = 25;
export const STOPPED_AFTER_SECONDS = 60;
/** No fix for this long: the position on screen may be outdated. */
export const STALE_AFTER_SECONDS = 5 * 60;

export type Motion = 'MOVING' | 'STOPPED' | 'STALE';

/**
 * Moving, stopped or no news. Phones only send a fix when they moved (the API
 * keeps fixes ≥ 15 m apart), so a courier standing still produces no fix: how
 * long the last fixes stayed in a small circle tells how long they have been
 * still.
 */
export function motionOf(
  fixes: ArrivalFix[],
  now: number
): { motion: Motion; stoppedForSeconds: number | null; ageSeconds: number } {
  const last = fixes[fixes.length - 1];
  const ageSeconds = Math.max(0, Math.round((now - last.capturedAt.getTime()) / 1000));
  if (ageSeconds > STALE_AFTER_SECONDS) {
    return { motion: 'STALE', stoppedForSeconds: null, ageSeconds };
  }
  let stillSince = last.capturedAt;
  for (let i = fixes.length - 1; i >= 0; i--) {
    if (distanceMeters(fixes[i], last) > STILL_RADIUS_M) break;
    stillSince = fixes[i].capturedAt;
  }
  const stillFor = Math.max(0, Math.round((now - stillSince.getTime()) / 1000));
  return stillFor >= STOPPED_AFTER_SECONDS
    ? { motion: 'STOPPED', stoppedForSeconds: stillFor, ageSeconds }
    : { motion: 'MOVING', stoppedForSeconds: null, ageSeconds };
}
