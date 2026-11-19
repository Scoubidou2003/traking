import { ShipmentStatus } from '@prisma/client';

/**
 * Shipment lifecycle — the ONLY place the allowed transitions are defined.
 *
 * Every status write in the codebase goes through ShipmentLifecycleService,
 * which calls `assertTransition` below; controllers and the UI never decide on
 * their own whether a move is legal.
 *
 * Actor kinds:
 *  - OPS      staff holding `shipments:transition` (dispatcher, admin, owner)
 *  - COURIER  the courier the shipment is assigned to (checked by the caller)
 *  - SYSTEM   transitions applied as a side effect of another operation
 *             (assignment, tour start, proof of delivery, cancellation)
 *
 * DELIVERED is SYSTEM-only on purpose: it can only be reached through
 * DeliveryProofsService, which enforces the organization's proof rules.
 */

export type TransitionActor = 'OPS' | 'COURIER' | 'SYSTEM';

const S = ShipmentStatus;

/** Statuses after which the parcel's journey is over. */
export const TERMINAL_STATUSES: readonly ShipmentStatus[] = [
  S.DELIVERED,
  S.RETURNED_TO_SENDER,
  S.CANCELLED,
];

/** Statuses where the parcel is with (or headed to) a courier for delivery. */
export const COURIER_STATUSES: readonly ShipmentStatus[] = [
  S.ASSIGNED_TO_COURIER,
  S.OUT_FOR_DELIVERY,
  S.DELIVERY_ATTEMPTED,
];

/** Transitions that must carry a reason (kept on the event and shown to staff). */
export const REASON_REQUIRED: readonly ShipmentStatus[] = [
  S.CANCELLED,
  S.ON_HOLD,
  S.DELIVERY_ATTEMPTED,
  S.DELIVERY_FAILED,
  S.RETURN_IN_PROGRESS,
];

/** from -> allowed targets */
export const TRANSITIONS: Readonly<Record<ShipmentStatus, readonly ShipmentStatus[]>> = {
  [S.CREATED]: [
    S.PICKUP_PENDING,
    S.PICKED_UP,
    S.AT_ORIGIN_HUB,
    S.ASSIGNED_TO_COURIER,
    S.ON_HOLD,
    S.CANCELLED,
  ],
  [S.PICKUP_PENDING]: [S.PICKED_UP, S.AT_ORIGIN_HUB, S.ON_HOLD, S.CANCELLED],
  [S.PICKED_UP]: [
    S.AT_ORIGIN_HUB,
    S.IN_TRANSIT,
    S.AT_DESTINATION_HUB,
    S.ASSIGNED_TO_COURIER,
    S.ON_HOLD,
  ],
  [S.AT_ORIGIN_HUB]: [
    S.IN_TRANSIT,
    S.AT_DESTINATION_HUB,
    S.ASSIGNED_TO_COURIER,
    S.ON_HOLD,
    S.RETURN_IN_PROGRESS,
    S.CANCELLED,
  ],
  [S.IN_TRANSIT]: [S.AT_DESTINATION_HUB, S.AT_ORIGIN_HUB, S.ON_HOLD],
  [S.AT_DESTINATION_HUB]: [S.ASSIGNED_TO_COURIER, S.IN_TRANSIT, S.ON_HOLD, S.RETURN_IN_PROGRESS],
  [S.ASSIGNED_TO_COURIER]: [S.OUT_FOR_DELIVERY, S.AT_DESTINATION_HUB, S.AT_ORIGIN_HUB, S.ON_HOLD],
  [S.OUT_FOR_DELIVERY]: [
    S.DELIVERED,
    S.DELIVERY_ATTEMPTED,
    S.DELIVERY_FAILED,
    S.AT_DESTINATION_HUB,
  ],
  [S.DELIVERY_ATTEMPTED]: [
    S.OUT_FOR_DELIVERY,
    S.ASSIGNED_TO_COURIER,
    S.AT_DESTINATION_HUB,
    S.RETURN_IN_PROGRESS,
    S.DELIVERY_FAILED,
  ],
  [S.DELIVERY_FAILED]: [
    S.AT_DESTINATION_HUB,
    S.ASSIGNED_TO_COURIER,
    S.RETURN_IN_PROGRESS,
    S.ON_HOLD,
  ],
  [S.RETURN_IN_PROGRESS]: [S.RETURNED_TO_SENDER, S.AT_ORIGIN_HUB],
  [S.ON_HOLD]: [
    S.AT_ORIGIN_HUB,
    S.AT_DESTINATION_HUB,
    S.IN_TRANSIT,
    S.ASSIGNED_TO_COURIER,
    S.RETURN_IN_PROGRESS,
    S.CANCELLED,
  ],
  [S.DELIVERED]: [],
  [S.RETURNED_TO_SENDER]: [],
  [S.CANCELLED]: [],
};

/**
 * Which actors may drive a shipment INTO a given status.
 * (SYSTEM may perform every legal transition.)
 */
const TARGET_ACTORS: Readonly<Record<ShipmentStatus, readonly TransitionActor[]>> = {
  [S.CREATED]: [],
  [S.PICKUP_PENDING]: ['OPS'],
  [S.PICKED_UP]: ['OPS', 'COURIER'],
  [S.AT_ORIGIN_HUB]: ['OPS'],
  [S.IN_TRANSIT]: ['OPS'],
  [S.AT_DESTINATION_HUB]: ['OPS'],
  // Assignment goes through the assign endpoint (SYSTEM) so the courier and
  // tour are always recorded alongside the status.
  [S.ASSIGNED_TO_COURIER]: [],
  [S.OUT_FOR_DELIVERY]: ['COURIER'],
  [S.DELIVERY_ATTEMPTED]: ['COURIER'],
  [S.DELIVERY_FAILED]: ['COURIER', 'OPS'],
  [S.DELIVERED]: [],
  [S.RETURN_IN_PROGRESS]: ['OPS'],
  [S.RETURNED_TO_SENDER]: ['OPS'],
  [S.CANCELLED]: [],
  [S.ON_HOLD]: ['OPS'],
};

export type TransitionCheck =
  | { ok: true }
  | {
      ok: false;
      code: 'SAME_STATUS' | 'TERMINAL' | 'NOT_ALLOWED' | 'ACTOR_NOT_ALLOWED' | 'REASON_REQUIRED';
    };

export function checkTransition(
  from: ShipmentStatus,
  to: ShipmentStatus,
  actor: TransitionActor,
  reason?: string | null,
): TransitionCheck {
  if (from === to) return { ok: false, code: 'SAME_STATUS' };
  if (TERMINAL_STATUSES.includes(from)) return { ok: false, code: 'TERMINAL' };
  if (!TRANSITIONS[from].includes(to)) return { ok: false, code: 'NOT_ALLOWED' };
  if (actor !== 'SYSTEM' && !TARGET_ACTORS[to].includes(actor)) {
    return { ok: false, code: 'ACTOR_NOT_ALLOWED' };
  }
  if (REASON_REQUIRED.includes(to) && !reason?.trim())
    return { ok: false, code: 'REASON_REQUIRED' };
  return { ok: true };
}

/** Targets an actor may pick from the current status (drives the UI's action menu). */
export function availableTransitions(
  from: ShipmentStatus,
  actor: TransitionActor,
): ShipmentStatus[] {
  return TRANSITIONS[from].filter((to) => actor === 'SYSTEM' || TARGET_ACTORS[to].includes(actor));
}

export function isTerminal(status: ShipmentStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

/** Statuses whose events are announced on the public tracking page. */
export const PUBLIC_STATUS_LABEL_KEYS: Readonly<Record<ShipmentStatus, string>> =
  Object.fromEntries(Object.values(S).map((s) => [s, `shipment.status.${s}`])) as Record<
    ShipmentStatus,
    string
  >;
