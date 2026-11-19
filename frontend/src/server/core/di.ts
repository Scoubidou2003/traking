import 'reflect-metadata';

/**
 * Minimal dependency injection for the server services.
 *
 * The services ported from the NestJS backend keep their constructor
 * injection (`constructor(private readonly prisma: PrismaService, …)`): with
 * `emitDecoratorMetadata`, the parameter types are read from the
 * `design:paramtypes` metadata and every service is a singleton, exactly as
 * NestJS's default scope. Tokens (`@Inject(STORAGE_PROVIDER)`) map to factories
 * registered with `provide()`.
 *
 * The container lives on globalThis: one per server instance, shared by every
 * route handler bundle and kept across Next's dev hot reloads.
 */
export type Constructor<T = unknown> = new (...args: any[]) => T;
export type AbstractConstructor<T = unknown> = abstract new (...args: any[]) => T;
export type Token<T = unknown> = Constructor<T> | AbstractConstructor<T> | string | symbol;

// Registered symbols: stable across Next's dev hot reloads (the container outlives a reload).
const INJECT_TOKENS = Symbol.for('hexatrace:di:inject-tokens');
const OPTIONAL_PARAMS = Symbol.for('hexatrace:di:optional-params');

/** Marks a class as a service (backend: @Injectable()). Metadata only. */
export function Injectable(): ClassDecorator {
  return () => undefined;
}

/** Injects a token instead of the parameter's type (backend: @Inject(TOKEN)). */
export function Inject(token: Token): ParameterDecorator {
  return (target, _key, index) => {
    const map: Map<number, Token> = Reflect.getOwnMetadata(INJECT_TOKENS, target) ?? new Map();
    map.set(index, token);
    Reflect.defineMetadata(INJECT_TOKENS, map, target);
  };
}

/** Resolves to undefined when nothing provides the dependency (backend: @Optional()). */
export function Optional(): ParameterDecorator {
  return (target, _key, index) => {
    const set: Set<number> = Reflect.getOwnMetadata(OPTIONAL_PARAMS, target) ?? new Set();
    set.add(index);
    Reflect.defineMetadata(OPTIONAL_PARAMS, set, target);
  };
}

function nameOf(token: Token): string {
  return typeof token === 'function' ? token.name : String(token);
}

export class Container {
  private readonly instances = new Map<Token, unknown>();
  private readonly factories = new Map<Token, () => unknown>();
  private readonly resolving = new Set<Token>();

  /** Registers how to build a token (backend: `{ provide, useFactory }`). */
  provide<T>(token: Token<T>, factory: () => T): void {
    this.factories.set(token, factory);
    this.instances.delete(token);
  }

  /** Replaces a dependency with a ready instance (tests: fakes). */
  override<T>(token: Token<T>, instance: T): void {
    this.instances.set(token, instance);
  }

  has(token: Token): boolean {
    return this.instances.has(token) || this.factories.has(token) || typeof token === 'function';
  }

  get<T>(token: Token<T>): T {
    if (this.instances.has(token)) return this.instances.get(token) as T;
    if (this.resolving.has(token)) {
      throw new Error(`Circular dependency while resolving ${nameOf(token)}`);
    }
    this.resolving.add(token);
    try {
      const factory = this.factories.get(token);
      let instance: T;
      if (factory) instance = factory() as T;
      else if (typeof token === 'function') instance = this.construct(token as Constructor<T>);
      else throw new Error(`Nothing provides ${nameOf(token)}`);
      this.instances.set(token, instance);
      // NestJS lifecycle: onModuleInit once the provider exists.
      const init = (instance as { onModuleInit?: () => unknown }).onModuleInit;
      if (typeof init === 'function') {
        const result = init.call(instance);
        if (result instanceof Promise) {
          result.catch(err => {
            // eslint-disable-next-line no-console
            console.error(`onModuleInit of ${nameOf(token)} failed:`, err);
          });
        }
      }
      return instance;
    } finally {
      this.resolving.delete(token);
    }
  }

  private construct<T>(cls: Constructor<T>): T {
    const types: unknown[] = Reflect.getMetadata('design:paramtypes', cls) ?? [];
    const tokens: Map<number, Token> = Reflect.getOwnMetadata(INJECT_TOKENS, cls) ?? new Map();
    const optional: Set<number> = Reflect.getOwnMetadata(OPTIONAL_PARAMS, cls) ?? new Set();
    const args = types.map((type, index) => {
      const token = tokens.get(index) ?? (type as Token);
      if (optional.has(index) && !this.canResolve(token)) return undefined;
      if (token === Object || token === undefined) {
        throw new Error(
          `Cannot resolve parameter #${index} of ${cls.name}: its type is not a class (use @Inject)`
        );
      }
      return this.get(token);
    });
    return new cls(...args);
  }

  private canResolve(token: Token): boolean {
    return (
      this.instances.has(token) ||
      this.factories.has(token) ||
      (typeof token === 'function' && token !== Object)
    );
  }

  /** Test hook: forget every instance (factories stay registered). */
  reset(): void {
    this.instances.clear();
  }
}

const globalForContainer = globalThis as unknown as { __hexatraceContainer?: Container };
export const container: Container = (globalForContainer.__hexatraceContainer ??= new Container());

/** Shorthand: the singleton of a service. */
export function inject<T>(token: Token<T>): T {
  return container.get(token);
}
