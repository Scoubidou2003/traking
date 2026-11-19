import { createHash, randomUUID } from 'crypto';
import { kv } from '../core/kv';
import { config } from '../config';

/**
 * Rate limiting, with the algorithm of @nestjs/throttler (the backend's global
 * ThrottlerGuard): each route has its own counter per client address; a hit
 * expires `ttl` after it was made; the request that goes over `limit` blocks
 * the client on that route for `blockDuration` (= ttl).
 *
 * Storage: in memory by default. On Vercel, instances do not share memory, so
 * a shared store (Redis) is plugged in with `setThrottleStore` — see
 * server/integrations/redis.
 */
export interface ThrottleResult {
  totalHits: number;
  /** Seconds until the counting window resets. */
  timeToExpire: number;
  isBlocked: boolean;
  /** Seconds until the block ends (0 when not blocked). */
  timeToBlockExpire: number;
}

export interface ThrottleStore {
  increment(
    key: string,
    ttlMs: number,
    limit: number,
    blockDurationMs: number
  ): Promise<ThrottleResult>;
}

interface Rec {
  hits: number[];
  expiresAt: number;
  blockExpiresAt: number;
  isBlocked: boolean;
}

/** Same bookkeeping as ThrottlerStorageService (single "default" throttler). */
export class MemoryThrottleStore implements ThrottleStore {
  private readonly records = new Map<string, Rec>();
  private lastSweep = Date.now();

  async increment(
    key: string,
    ttlMs: number,
    limit: number,
    blockDurationMs: number
  ): Promise<ThrottleResult> {
    const now = Date.now();
    this.sweep(now);
    let rec = this.records.get(key);
    if (!rec) {
      rec = { hits: [], expiresAt: now + ttlMs, blockExpiresAt: 0, isBlocked: false };
      this.records.set(key, rec);
    }
    rec.hits = rec.hits.filter(expiresAt => expiresAt > now);
    let timeToExpire = Math.ceil((rec.expiresAt - now) / 1000);
    if (timeToExpire <= 0) {
      rec.expiresAt = now + ttlMs;
      timeToExpire = Math.ceil((rec.expiresAt - now) / 1000);
    }
    if (rec.isBlocked && Math.ceil((rec.blockExpiresAt - now) / 1000) <= 0) {
      rec.isBlocked = false;
      rec.hits = [];
    }
    if (!rec.isBlocked) rec.hits.push(now + ttlMs);
    if (rec.hits.length > limit && !rec.isBlocked) {
      rec.isBlocked = true;
      rec.blockExpiresAt = now + blockDurationMs;
    }
    return {
      totalHits: rec.hits.length,
      timeToExpire,
      isBlocked: rec.isBlocked,
      timeToBlockExpire: Math.ceil((rec.blockExpiresAt - now) / 1000),
    };
  }

  /** Drops idle records once a minute (the backend sweeps on a timer). */
  private sweep(now: number): void {
    if (now - this.lastSweep < 60_000) return;
    this.lastSweep = now;
    for (const [key, rec] of this.records) {
      if (rec.isBlocked && rec.blockExpiresAt > now) continue;
      if (rec.expiresAt > now) continue;
      if (rec.hits.some(expiresAt => expiresAt > now)) continue;
      this.records.delete(key);
    }
  }

  /** Test hook. */
  clear(): void {
    this.records.clear();
  }
}

/**
 * The same algorithm in Redis, atomically (one Lua script per hit), so every
 * serverless instance shares the counters — the in-memory store is per
 * instance. Hit expirations live in a sorted set, the window and block in a hash.
 */
const INCREMENT_SCRIPT = `
local now = tonumber(ARGV[1]); local ttl = tonumber(ARGV[2])
local limit = tonumber(ARGV[3]); local block = tonumber(ARGV[4])
local h = KEYS[1]; local z = KEYS[2]
if redis.call('EXISTS', h) == 0 then
  redis.call('HSET', h, 'expiresAt', now + ttl, 'blockExpiresAt', 0, 'isBlocked', 0)
end
redis.call('ZREMRANGEBYSCORE', z, '-inf', now)
local expiresAt = tonumber(redis.call('HGET', h, 'expiresAt'))
local tte = math.ceil((expiresAt - now) / 1000)
if tte <= 0 then
  expiresAt = now + ttl
  redis.call('HSET', h, 'expiresAt', expiresAt)
  tte = math.ceil((expiresAt - now) / 1000)
end
local isBlocked = tonumber(redis.call('HGET', h, 'isBlocked'))
local blockAt = tonumber(redis.call('HGET', h, 'blockExpiresAt'))
if isBlocked == 1 and math.ceil((blockAt - now) / 1000) <= 0 then
  isBlocked = 0
  redis.call('HSET', h, 'isBlocked', 0)
  redis.call('DEL', z)
end
if isBlocked == 0 then redis.call('ZADD', z, now + ttl, ARGV[5]) end
local hits = redis.call('ZCARD', z)
if hits > limit and isBlocked == 0 then
  isBlocked = 1
  blockAt = now + block
  redis.call('HSET', h, 'isBlocked', 1, 'blockExpiresAt', blockAt)
end
local keep = math.max(ttl, blockAt - now) + 1000
redis.call('PEXPIRE', h, keep)
redis.call('PEXPIRE', z, keep)
return { hits, tte, isBlocked, math.ceil((blockAt - now) / 1000) }`;

export class SharedThrottleStore implements ThrottleStore {
  async increment(
    key: string,
    ttlMs: number,
    limit: number,
    blockDurationMs: number
  ): Promise<ThrottleResult> {
    const fallback = new MemoryThrottleStore();
    const [totalHits, timeToExpire, isBlocked, timeToBlockExpire] = await kv().eval<number[]>(
      INCREMENT_SCRIPT,
      [`throttle:${key}`, `throttle:${key}:hits`],
      [Date.now(), ttlMs, limit, blockDurationMs, randomUUID()],
      async () => {
        const r = await fallback.increment(key, ttlMs, limit, blockDurationMs);
        return [r.totalHits, r.timeToExpire, r.isBlocked ? 1 : 0, r.timeToBlockExpire];
      }
    );
    return { totalHits, timeToExpire, isBlocked: isBlocked === 1, timeToBlockExpire };
  }
}

const globalStore = globalThis as unknown as { __hexatraceThrottleStore?: ThrottleStore };
let store: ThrottleStore = (globalStore.__hexatraceThrottleStore ??= new MemoryThrottleStore());

export function setThrottleStore(next: ThrottleStore): void {
  store = next;
  globalStore.__hexatraceThrottleStore = next;
}

export function getThrottleStore(): ThrottleStore {
  return store;
}

/** A route's own limit (backend: `@Throttle({ default: { limit, ttl } })`). */
export interface ThrottleOverride {
  limit: number;
  /** Milliseconds. */
  ttl: number;
}

/**
 * Counts one request of `tracker` on `routeId`. Returns the headers to set,
 * or `blocked` with the Retry-After value.
 */
export async function throttle(
  routeId: string,
  tracker: string,
  override?: ThrottleOverride
): Promise<
  { blocked: false; headers: Record<string, string> } | { blocked: true; retryAfter: number }
> {
  const limit = override?.limit ?? config.get<number>('throttle.limit', 100);
  const ttl = override?.ttl ?? config.get<number>('throttle.ttl', 60) * 1000;
  // The backend keyed by "<Controller>-<handler>-default-<ip>"; route ids play that role.
  const key = createHash('sha256').update(`${routeId}-default-${tracker}`).digest('hex');
  const r = await store.increment(key, ttl, limit, ttl);
  if (r.isBlocked) return { blocked: true, retryAfter: r.timeToBlockExpire };
  return {
    blocked: false,
    headers: {
      'X-RateLimit-Limit': String(limit),
      'X-RateLimit-Remaining': String(Math.max(0, limit - r.totalHits)),
      'X-RateLimit-Reset': String(r.timeToExpire),
    },
  };
}
