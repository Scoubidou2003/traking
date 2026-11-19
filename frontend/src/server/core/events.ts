import 'reflect-metadata';
import { container, type Constructor } from './di';
import { logger } from '../logging/logger';

/**
 * In-process domain events — the equivalent of @nestjs/event-emitter
 * (EventEmitter2 + @OnEvent) as the backend used it:
 *  - `emit()` calls synchronous listeners right away and does not wait for
 *    `{ async: true }` ones, which run on the next tick;
 *  - listeners are methods of singleton services.
 *
 * Serverless: a function may be frozen once its response is sent, which would
 * cut asynchronous listeners short. Every listener run is tracked, and the
 * route wrapper keeps the function alive until they settle (`settle()` inside
 * Next's `after()`).
 */
export interface OnEventOptions {
  async?: boolean;
  promisify?: boolean;
}

interface Listener {
  cls: Constructor;
  method: string;
  options: OnEventOptions;
}

const registry = new Map<string, Listener[]>();
const globalPending = globalThis as unknown as { __hexatracePendingEvents?: Set<Promise<unknown>> };
const pending: Set<Promise<unknown>> = (globalPending.__hexatracePendingEvents ??= new Set());

/** Registers a service method as a listener (backend: @OnEvent). */
export function OnEvent(event: string, options: OnEventOptions = {}): MethodDecorator {
  return (target, key) => {
    const list = registry.get(event) ?? [];
    const cls = (target as { constructor: Constructor }).constructor;
    if (!list.some(l => l.cls === cls && l.method === String(key))) {
      list.push({ cls, method: String(key), options });
    }
    registry.set(event, list);
  };
}

function track(promise: Promise<unknown>, event: string): void {
  const guarded = promise.catch(err => {
    logger.error(
      `Listener of "${event}" failed: ${(err as Error)?.message}`,
      (err as Error)?.stack,
      'EventEmitter'
    );
  });
  pending.add(guarded);
  void guarded.finally(() => pending.delete(guarded));
}

/** Same surface as EventEmitter2 for what the services use. */
export class EventEmitter2 {
  emit(event: string, ...payload: unknown[]): boolean {
    const listeners = registry.get(event) ?? [];
    for (const l of listeners) {
      const instance = container.get(l.cls) as Record<string, (...a: unknown[]) => unknown>;
      const call = () => instance[l.method](...payload);
      if (l.options.async) {
        track(new Promise(resolve => setImmediate(resolve)).then(call), event);
      } else {
        const result = call();
        if (result instanceof Promise) track(result, event);
      }
    }
    return listeners.length > 0;
  }

  async emitAsync(event: string, ...payload: unknown[]): Promise<unknown[]> {
    const listeners = registry.get(event) ?? [];
    return Promise.all(
      listeners.map(l => {
        const instance = container.get(l.cls) as Record<string, (...a: unknown[]) => unknown>;
        return instance[l.method](...payload);
      })
    );
  }
}

/** Resolves once every listener started so far has finished. */
export async function settle(): Promise<void> {
  while (pending.size > 0) {
    await Promise.allSettled([...pending]);
  }
}
