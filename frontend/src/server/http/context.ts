import { AsyncLocalStorage } from 'async_hooks';

/**
 * Per-request context (NestJS: request-context.als + nestjs-i18n's context).
 * Lets services and logs read the correlation id, the acting user and the
 * request language without passing them down explicitly.
 */
export interface RequestStore {
  requestId?: string;
  userId?: string;
  /** Resolved language of the request (see i18n/translate.ts). */
  lang?: string;
}

export const requestContextStorage = new AsyncLocalStorage<RequestStore>();

export function getRequestId(): string | undefined {
  return requestContextStorage.getStore()?.requestId;
}

export function getActorId(): string | undefined {
  return requestContextStorage.getStore()?.userId;
}

export function setActorId(userId: string): void {
  const store = requestContextStorage.getStore();
  if (store) store.userId = userId;
}

export function getRequestLang(): string | undefined {
  return requestContextStorage.getStore()?.lang;
}
