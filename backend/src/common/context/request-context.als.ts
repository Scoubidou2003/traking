import { AsyncLocalStorage } from 'async_hooks';

/**
 * Per-request store propagated across async boundaries via AsyncLocalStorage.
 * Opened by RequestContextMiddleware; read by LoggerService so every log line —
 * including those emitted deep inside services — carries the same correlation
 * id without threading it through every call.
 */
export interface RequestStore {
  requestId?: string;
  /**
   * The authenticated actor, set by JwtStrategy once the token is validated.
   * Absent on public routes and before authentication runs.
   */
  userId?: string;
}

export const requestContextStorage = new AsyncLocalStorage<RequestStore>();

/** The current request's correlation id, or undefined outside a request. */
export function getRequestId(): string | undefined {
  return requestContextStorage.getStore()?.requestId;
}

/** The current authenticated actor's id, or undefined when unauthenticated. */
export function getActorId(): string | undefined {
  return requestContextStorage.getStore()?.userId;
}

/**
 * Records the authenticated actor on the current request's store.
 * No-op outside a request scope, so it is safe to call from anywhere.
 */
export function setActorId(userId: string): void {
  const store = requestContextStorage.getStore();
  if (store) store.userId = userId;
}
