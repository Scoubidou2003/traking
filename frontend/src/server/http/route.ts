import 'reflect-metadata';
import { randomUUID } from 'crypto';
import type { NextRequest } from 'next/server';
import { resolveRequestLanguage } from '../i18n/translate';
import { logger } from '../logging/logger';
import { clientIp, normalizeIp } from './client-ip';
import { requestContextStorage } from './context';
import { toErrorResult } from './errors';
import {
  HttpException,
  HttpStatus,
  PayloadTooLargeException,
  ThrottlerException,
} from './exceptions';
import { throttle, type ThrottleOverride } from './throttle';
import { validateDto, type DtoClass } from './validation';

/**
 * Route handler wrapper: reproduces, in the same order, what the NestJS
 * backend applied to every request —
 *   request id + ALS context + language (RequestContextMiddleware, nestjs-i18n)
 *   → rate limit (global ThrottlerGuard, before authentication)
 *   → authentication / authorization (guards; see `setRequestAuthenticator`)
 *   → body parsing (1 MB JSON / urlencoded) and DTO validation (ValidationPipe)
 *   → handler → JSON reply (201 for POST, 200 otherwise, unless `status`)
 *   → access log + slow-request warning (Logging/Performance interceptors)
 *   → errors through the AllExceptionsFilter port
 * and sets Helmet's headers on every API response.
 */

/** Headers Helmet set on every backend response (same configuration as main.ts). */
const HELMET_HEADERS: Record<string, string> = {
  'Content-Security-Policy':
    "default-src 'self';base-uri 'self';font-src 'self' https: data:;form-action 'self';frame-ancestors 'self';img-src 'self' data:;object-src 'none';script-src 'self';script-src-attr 'none';style-src 'self' https: 'unsafe-inline';upgrade-insecure-requests",
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Origin-Agent-Cluster': '?1',
  'Referrer-Policy': 'no-referrer',
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'X-DNS-Prefetch-Control': 'off',
  'X-Download-Options': 'noopen',
  'X-Frame-Options': 'DENY',
  'X-Permitted-Cross-Domain-Policies': 'none',
  'X-XSS-Protection': '0',
};

const JSON_BODY_LIMIT = 1024 * 1024;
const SLOW_REQUEST_MS = 1000;

export type RouteParams = Record<string, string | string[]>;

/** What the authentication step hands to the handler (filled in by the auth module). */
export interface RequestPrincipal {
  user?: { id: string } & Record<string, unknown>;
}

export interface RouteContext<TBody, TQuery, TParams extends RouteParams> {
  req: NextRequest;
  body: TBody;
  query: TQuery;
  params: TParams;
  /** Authenticated user (undefined on public routes). */
  user: RequestPrincipal['user'];
  ip: string;
  requestId: string;
  lang: string;
  /** Extra response headers (e.g. Set-Cookie, Cache-Control). */
  headers: Headers;
}

export interface RouteDefinition<TBody, TQuery, TParams extends RouteParams> {
  /**
   * Stable identifier, used as the rate-limit key — the backend keyed by
   * "<Controller>-<handler>", e.g. 'AuthController.login'.
   */
  id: string;
  /** No authentication (backend: `@Public()`). */
  public?: boolean;
  /** Route-specific options read by the authenticator (permissions, ownership, step-up…). */
  auth?: Record<string, unknown>;
  /** `false` = never limited (backend: `@SkipThrottle()`). */
  throttle?: ThrottleOverride | false;
  body?: DtoClass<TBody & object>;
  query?: DtoClass<TQuery & object>;
  /** Success status (backend: `@HttpCode`). Default 201 for POST, else 200. */
  status?: number;
  handler: (ctx: RouteContext<TBody, TQuery, TParams>) => Promise<unknown> | unknown;
}

export type Authenticator = (
  req: NextRequest,
  route: { id: string; public: boolean; auth?: Record<string, unknown> },
  ip: string
) => Promise<RequestPrincipal>;

let authenticator: Authenticator | null = null;

/** Installed by the auth module: JWT, password-change, IP allowlist, step-up, permissions… */
export function setRequestAuthenticator(fn: Authenticator): void {
  authenticator = fn;
}

function urlOf(req: NextRequest): { url: URL; path: string } {
  const url = new URL(req.url);
  return { url, path: `${url.pathname}${url.search}` };
}

function queryObject(url: URL): Record<string, string | string[]> {
  // Express's default "extended" query parser keeps repeated keys as arrays.
  const out: Record<string, string | string[]> = {};
  for (const [key, value] of url.searchParams) {
    const prev = out[key];
    out[key] = prev === undefined ? value : Array.isArray(prev) ? [...prev, value] : [prev, value];
  }
  return out;
}

async function readBody(req: NextRequest): Promise<unknown> {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  const type = (req.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  const isJson = type === 'application/json' || type.endsWith('+json');
  const isForm = type === 'application/x-www-form-urlencoded';
  if (!isJson && !isForm) return undefined;

  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > JSON_BODY_LIMIT) throw new PayloadTooLargeException('request entity too large');
  const raw = await req.text();
  if (Buffer.byteLength(raw) > JSON_BODY_LIMIT) {
    throw new PayloadTooLargeException('request entity too large');
  }
  if (raw.length === 0) return undefined;
  if (isForm) return Object.fromEntries(new URLSearchParams(raw));
  try {
    return JSON.parse(raw);
  } catch (err) {
    // Same answer as Express's body-parser through Nest: 400 with the parser message.
    throw new HttpException(
      { statusCode: 400, message: (err as Error).message, error: 'Bad Request' },
      HttpStatus.BAD_REQUEST
    );
  }
}

function serialize(result: unknown, status: number, headers: Headers): Response {
  // Nest's Express adapter: nil → empty body, object → JSON, anything else → text.
  if (result === undefined || result === null) return new Response(null, { status, headers });
  if (result instanceof Response) return result;
  if (typeof result === 'object') {
    headers.set('Content-Type', 'application/json; charset=utf-8');
    return new Response(JSON.stringify(result), { status, headers });
  }
  headers.set('Content-Type', 'text/html; charset=utf-8');
  return new Response(String(result), { status, headers });
}

export function route<
  TBody = undefined,
  TQuery = Record<string, string | string[]>,
  TParams extends RouteParams = RouteParams,
>(def: RouteDefinition<TBody, TQuery, TParams>) {
  return async (req: NextRequest, segment: { params: Promise<TParams> }): Promise<Response> => {
    const requestId = randomUUID();
    const started = Date.now();
    const { url, path } = urlOf(req);
    const lang = resolveRequestLanguage(url, req.headers);
    const headers = new Headers({ 'X-Request-Id': requestId });
    for (const [k, v] of Object.entries(HELMET_HEADERS)) headers.set(k, v);

    return requestContextStorage.run({ requestId, lang }, async () => {
      let user: RequestPrincipal['user'];
      let body: unknown;
      const params = ((await segment?.params) ?? {}) as TParams;
      const query = queryObject(url);
      let ip = '';
      try {
        ip = clientIp(req.headers);
        // Express parsed the body before any Nest guard: a malformed or
        // oversized body is answered before rate limiting and authentication.
        body = await readBody(req);

        if (def.throttle !== false) {
          const r = await throttle(def.id, normalizeIp(ip), def.throttle);
          if (r.blocked) {
            headers.set('Retry-After', String(r.retryAfter));
            throw new ThrottlerException();
          }
          for (const [k, v] of Object.entries(r.headers)) headers.set(k, v);
        }

        if (authenticator) {
          ({ user } = await authenticator(
            req,
            { id: def.id, public: !!def.public, auth: def.auth },
            ip
          ));
        } else if (!def.public) {
          throw new Error(`No authenticator installed for protected route ${def.id}`);
        }

        const validBody = def.body ? await validateDto(def.body, body) : body;
        const validQuery = def.query ? await validateDto(def.query, query) : query;

        const result = await def.handler({
          req,
          body: validBody as TBody,
          query: validQuery as TQuery,
          params,
          user,
          ip,
          requestId,
          lang,
          headers,
        });
        const status = def.status ?? (req.method === 'POST' ? 201 : 200);
        const response = serialize(result, status, headers);
        finish(req.method, path, response.status, started, user?.id);
        return response;
      } catch (exception) {
        const {
          status,
          body: errorBody,
          headers: extra,
        } = toErrorResult(exception, {
          url: path,
          method: req.method,
          requestId,
          headers: req.headers,
          body,
          query,
          params,
          userId: user?.id,
        });
        for (const [k, v] of Object.entries(extra)) headers.set(k, v);
        headers.set('Content-Type', 'application/json; charset=utf-8');
        const duration = Date.now() - started;
        logger.error(
          `Request failed: ${req.method} ${path} after ${duration}ms - ${(exception as Error)?.message}`,
          (exception as Error)?.stack,
          'Performance'
        );
        return new Response(JSON.stringify(errorBody), { status, headers });
      }
    });
  };
}

function finish(method: string, path: string, status: number, started: number, userId?: string) {
  const duration = Date.now() - started;
  logger.logHttpRequest(method, path, status, duration, userId);
  if (duration > SLOW_REQUEST_MS) {
    logger.warn(`Slow request detected: ${method} ${path} took ${duration}ms`, 'Performance');
  }
}
