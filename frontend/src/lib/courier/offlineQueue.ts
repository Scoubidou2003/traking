/**
 * Offline queue for courier scans.
 *
 * Only operations that are safe to replay later are queued (pickup and
 * loading scans): each keeps its idempotency key and its real `occurredAt`, so
 * a replay is deduplicated by the API and the history shows when the scan
 * actually happened. Deliveries are NOT queued — a proof of delivery is only
 * final once the server has accepted it.
 *
 * Storage is localStorage, namespaced per user and wiped on sign-out
 * (clearCourierStorage). It holds tracking numbers and timestamps only.
 */
import type { ScanContext } from '@/types/logistics';

export interface QueuedScan {
  id: string;
  code: string;
  context: ScanContext;
  occurredAt: string;
  idempotencyKey: string;
  attempts: number;
}

const PREFIX = 'hexatrace:courier:';
const MAX_ITEMS = 200;

function key(userId: string) {
  return `${PREFIX}${userId}:scans`;
}

function read(userId: string): QueuedScan[] {
  try {
    return JSON.parse(localStorage.getItem(key(userId)) ?? '[]') as QueuedScan[];
  } catch {
    return [];
  }
}

function write(userId: string, items: QueuedScan[]) {
  try {
    localStorage.setItem(key(userId), JSON.stringify(items.slice(-MAX_ITEMS)));
  } catch {
    // Storage full or disabled: the scan stays in memory for this page only.
  }
  window.dispatchEvent(new Event('hexatrace:queue'));
}

export const scanQueue = {
  list: read,
  add(userId: string, item: QueuedScan) {
    write(userId, [...read(userId), item]);
  },
  remove(userId: string, id: string) {
    write(
      userId,
      read(userId).filter(i => i.id !== id)
    );
  },
  bump(userId: string, id: string) {
    write(
      userId,
      read(userId).map(i => (i.id === id ? { ...i, attempts: i.attempts + 1 } : i))
    );
  },
};

/** Remove every courier key from this browser (sign-out, account switch). */
export function clearCourierStorage() {
  try {
    Object.keys(localStorage)
      .filter(k => k.startsWith(PREFIX))
      .forEach(k => localStorage.removeItem(k));
  } catch {
    // Nothing stored.
  }
}
