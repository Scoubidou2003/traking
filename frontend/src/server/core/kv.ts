import { Redis } from '@upstash/redis';

/**
 * Small shared key-value store for state that NestJS kept in the memory of
 * its single long-running process (rate-limit counters, demo drives, locks).
 *
 * Serverless instances do not share memory: on Vercel the store is Redis
 * (Upstash, KV_REST_API_URL + KV_REST_API_TOKEN — the variables the Vercel
 * Marketplace integration sets; UPSTASH_REDIS_REST_URL/_TOKEN also work).
 * Without them (local development, tests) it is in-process memory, which is
 * exactly the backend's behaviour.
 */
export interface KvStore {
  get<T>(key: string): Promise<T | null>;
  /** Stores JSON; `ttlMs` expires the key. */
  set(key: string, value: unknown, ttlMs?: number): Promise<void>;
  del(key: string): Promise<void>;
  /** Sets only when absent (a lock); true when this call took it. */
  setIfAbsent(key: string, value: unknown, ttlMs: number): Promise<boolean>;
  /** Members of a set. */
  members(key: string): Promise<string[]>;
  addMember(key: string, member: string): Promise<void>;
  removeMember(key: string, member: string): Promise<void>;
  /** Atomically runs a Lua script (Redis) — memory store runs `fallback` instead. */
  eval<T>(
    script: string,
    keys: string[],
    args: (string | number)[],
    fallback: () => Promise<T>
  ): Promise<T>;
}

class MemoryKv implements KvStore {
  private readonly values = new Map<string, { value: unknown; expiresAt: number | null }>();
  private readonly sets = new Map<string, Set<string>>();

  private live(key: string) {
    const entry = this.values.get(key);
    if (entry && entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
      this.values.delete(key);
      return undefined;
    }
    return entry;
  }

  async get<T>(key: string): Promise<T | null> {
    const entry = this.live(key);
    return entry ? (structuredClone(entry.value) as T) : null;
  }

  async set(key: string, value: unknown, ttlMs?: number): Promise<void> {
    this.values.set(key, {
      value: structuredClone(value),
      expiresAt: ttlMs ? Date.now() + ttlMs : null,
    });
  }

  async del(key: string): Promise<void> {
    this.values.delete(key);
    this.sets.delete(key);
  }

  async setIfAbsent(key: string, value: unknown, ttlMs: number): Promise<boolean> {
    if (this.live(key)) return false;
    await this.set(key, value, ttlMs);
    return true;
  }

  async members(key: string): Promise<string[]> {
    return [...(this.sets.get(key) ?? [])];
  }

  async addMember(key: string, member: string): Promise<void> {
    const set = this.sets.get(key) ?? new Set<string>();
    set.add(member);
    this.sets.set(key, set);
  }

  async removeMember(key: string, member: string): Promise<void> {
    this.sets.get(key)?.delete(member);
  }

  async eval<T>(
    _s: string,
    _k: string[],
    _a: (string | number)[],
    fallback: () => Promise<T>
  ): Promise<T> {
    return fallback();
  }
}

class RedisKv implements KvStore {
  constructor(private readonly redis: Redis) {}

  async get<T>(key: string): Promise<T | null> {
    return (await this.redis.get<T>(key)) ?? null;
  }

  async set(key: string, value: unknown, ttlMs?: number): Promise<void> {
    if (ttlMs) await this.redis.set(key, value, { px: ttlMs });
    else await this.redis.set(key, value);
  }

  async del(key: string): Promise<void> {
    await this.redis.del(key);
  }

  async setIfAbsent(key: string, value: unknown, ttlMs: number): Promise<boolean> {
    return (await this.redis.set(key, value, { px: ttlMs, nx: true })) === 'OK';
  }

  async members(key: string): Promise<string[]> {
    return (await this.redis.smembers(key)) as string[];
  }

  async addMember(key: string, member: string): Promise<void> {
    await this.redis.sadd(key, member);
  }

  async removeMember(key: string, member: string): Promise<void> {
    await this.redis.srem(key, member);
  }

  async eval<T>(script: string, keys: string[], args: (string | number)[]): Promise<T> {
    return (await this.redis.eval(script, keys, args.map(String))) as T;
  }
}

function createKv(): KvStore {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return new RedisKv(new Redis({ url, token }));
  return new MemoryKv();
}

const globalKv = globalThis as unknown as { __hexatraceKv?: KvStore };

/** The process-wide store (kept across Next's dev hot reloads). */
export function kv(): KvStore {
  return (globalKv.__hexatraceKv ??= createKv());
}

/** Whether state is shared between instances (Redis configured). */
export function isSharedKv(): boolean {
  return kv() instanceof RedisKv;
}

/** Test hook: a fresh in-memory store. */
export function resetKvForTests(): void {
  globalKv.__hexatraceKv = new MemoryKv();
}
