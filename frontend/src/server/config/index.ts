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

/**
 * Same lookup order as `@nestjs/config`'s ConfigService.get: the validated
 * environment, then `process.env`, then the `configuration()` tree by dotted
 * path; `defaultValue` when all are undefined.
 */
export class ConfigService {
  // `any` by default, as @nestjs/config: callers type the value they read.

  get<T = any>(path: string, defaultValue?: T): T {
    const { validated: env, internal: tree } = load();
    const fromValidated = env[path];
    if (fromValidated !== undefined) return fromValidated as T;
    const fromProcess = process.env[path];
    if (fromProcess !== undefined) return fromProcess as T;
    const fromTree = byPath(tree, path);
    return (fromTree === undefined ? defaultValue : fromTree) as T;
  }

  getOrThrow<T = any>(path: string): T {
    const value = this.get<T>(path);
    if (value === undefined) throw new TypeError(`Configuration key "${path}" does not exist`);
    return value;
  }
}

export const config = new ConfigService();

/** Test hook: forget the cached configuration so a changed environment is re-read. */
export function resetConfigForTests(): void {
  validated = null;
  internal = null;
}
