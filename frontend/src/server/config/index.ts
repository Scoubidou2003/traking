import configuration, { type Configuration } from './configuration';
import { validateEnv } from './env.validation';

/**
 * Server configuration, the equivalent of NestJS's `ConfigModule` +
 * `ConfigService` (same `configuration()` factory, same `validateEnv`).
 *
 * Validated once, on first use: an invalid environment makes every API route
 * fail with the aggregated validation error in the logs, as NestJS refused to
 * boot. Server-only — never import from a client component.
 */
let validated: Record<string, unknown> | null = null;
let internal: Configuration | null = null;

function load(): { validated: Record<string, unknown>; internal: Configuration } {
  if (!validated || !internal) {
    validated = validateEnv(process.env as Record<string, unknown>) as unknown as Record<
      string,
      unknown
    >;
    // Vercel's file system is read-only and per instance: files must go to S3.
    if (process.env.VERCEL && process.env.STORAGE_PROVIDER === 'local') {
      throw new Error(
        'Invalid environment configuration — the application cannot start.\n' +
          '  - STORAGE_PROVIDER must be s3 on Vercel (local storage needs a writable disk)\n'
      );
    }
    internal = configuration();
  }
  return { validated, internal };
}

function byPath(source: unknown, path: string): unknown {
  let cur: unknown = source;
  for (const part of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

/** Values changed at runtime with `set()` (kept apart from the factory's tree). */
const overrides: Record<string, unknown> = {};

function setByPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split('.');
  let cur = target;
  for (const part of parts.slice(0, -1)) {
    if (cur[part] === null || typeof cur[part] !== 'object') cur[part] = {};
    cur = cur[part] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]] = value;
}

/**
 * Same lookup order as `@nestjs/config`'s ConfigService.get: the configuration
 * tree by dotted path (with `set()` values), then the validated environment,
 * then `process.env`; `defaultValue` when all are undefined.
 */
export class ConfigService {
  // `any` by default, as @nestjs/config: callers type the value they read.

  get<T = any>(path: string, defaultValue?: T): T {
    const { validated: env, internal: tree } = load();
    const fromOverride = byPath(overrides, path);
    if (fromOverride !== undefined) return fromOverride as T;
    const fromTree = byPath(tree, path);
    if (fromTree !== undefined) return fromTree as T;
    const fromValidated = env[path];
    if (fromValidated !== undefined) return fromValidated as T;
    const fromProcess = process.env[path];
    if (fromProcess !== undefined) return fromProcess as T;
    return defaultValue as T;
  }

  getOrThrow<T = any>(path: string): T {
    const value = this.get<T>(path);
    if (value === undefined) throw new TypeError(`Configuration key "${path}" does not exist`);
    return value;
  }

  /** Changes a value at runtime (as @nestjs/config: also mirrored to process.env). */
  set<T = unknown>(path: string, value: T): void {
    setByPath(overrides, path, value);
    process.env[path] = String(value);
  }
}

export const config = new ConfigService();

/** Test hook: forget the cached configuration so a changed environment is re-read. */
export function resetConfigForTests(): void {
  validated = null;
  internal = null;
  for (const key of Object.keys(overrides)) delete overrides[key];
}
