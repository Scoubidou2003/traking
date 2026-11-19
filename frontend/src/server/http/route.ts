import 'reflect-metadata';
import { randomUUID } from 'crypto';
import { after, type NextRequest } from 'next/server';
import { runGuards, type RouteAccess } from '../auth/guards';
import { bootstrapServer } from '../bootstrap';
import type { RequestUser } from '../common/authz/types';
import { inject } from '../core/di';
import { settle as settleEvents } from '../core/events';
import { AuditService } from '../modules/audit/audit.service';
import type { AuditMeta } from '../modules/audit/decorators/audit.decorator';
import { registerRoute, type RegisteredRoute, type RouteDoc } from '../openapi/registry';
import { startAudit } from './audit';
import { isMultipart, parseMultipart, type MultipartSpec } from './multipart';
import { toServiceRequest, type Request } from './request';
import { config } from '../config';
import { resolveRequestLanguage } from '../i18n/translate';
import { captureSentryMetric } from '../monitoring/sentry';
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

export interface RouteContext<TBody, TQuery, TParams extends RouteParams> {
  req: NextRequest;
  body: TBody;
  query: TQuery;
  params: TParams;
  /** Authenticated user (undefined on public routes). */
  user: RequestUser | undefined;
  ip: string;
  requestId: string;
  lang: string;
  /** The request as the backend services expect it (audit, request typing). */
  request: Request;
  /** Extra response headers (e.g. Set-Cookie, Cache-Control). */
  headers: Headers;
  /** Uploaded files, by field (routes declaring `multipart`). */
  files: Record<string, Express.Multer.File[]>;
}

export interface RouteDefinition<TBody, TQuery, TParams extends RouteParams> {
  /**
   * Stable identifier, used as the rate-limit key — the backend keyed by
   * "<Controller>-<handler>", e.g. 'AuthController.login'.
   */
  id: string;
  /** HTTP method of the export (documented in /docs). */
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /**
   * Route pattern, Express style (e.g. /api/v1/shipments/:id): the audit
   * trail derives the resource from it and /docs documents it.
   */
  path: string;
  /** No authentication (backend: `@Public()`). */
  public?: boolean;
  /** Authorization (backend: permission / ownership / step-up… decorators). */
  access?: RouteAccess;
  /** Audit trail: override (backend: `@Audit(meta)`) or `false` (backend: `@NoAudit()`). */
  audit?: AuditMeta | false;
  /**
   * Route-specific guard (backend: `@UseGuards(...)` on the handler): runs after
   * the global guards, before auditing and validation; may supply the user
   * (e.g. the login's credential check).
   */
  guard?: (input: { req: NextRequest; body: unknown; ip: string }) => Promise<RequestUser | void>;
  /** `false` = never limited (backend: `@SkipThrottle()`). */
  throttle?: ThrottleOverride | false;
  /**
   * Route parameter pipes (backend: `@Param('id', ParseUUIDPipe)`), run before
   * body/query validation as Nest ran a handler's parameters in order.
   */
  params?: Record<string, (value: unknown) => unknown>;
  /** multipart/form-data upload (backend: FileInterceptor / FileFieldsInterceptor). */
  multipart?: MultipartSpec;
  body?: DtoClass<TBody & object>;
  query?: DtoClass<TQuery & object>;
  /** Success status (backend: `@HttpCode`). Default 201 for POST, else 200. */
  status?: number;
  /** OpenAPI: summary of the operation and its tag (backend: @ApiOperation / @ApiTags). */
  doc?: RouteDoc;
  handler: (ctx: RouteContext<TBody, TQuery, TParams>) => Promise<unknown> | unknown;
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
  // A handler streaming or sending a file builds its own Response: add ours.
  if (result instanceof Response) {
    headers.forEach((value, key) => {
      if (!result.headers.has(key)) result.headers.set(key, value);
    });
    return result;
  }
  // Nest's Express adapter: nil → empty body, object → JSON, anything else → text.
  if (result === undefined || result === null) return new Response(null, { status, headers });
  // Express keeps a Content-Type the handler already set (backend: @Header).
  if (typeof result === 'object') {
    if (!headers.has('Content-Type'))
      headers.set('Content-Type', 'application/json; charset=utf-8');
    return new Response(JSON.stringify(result), { status, headers });
  }
  if (!headers.has('Content-Type')) headers.set('Content-Type', 'text/html; charset=utf-8');
  return new Response(String(result), { status, headers });
}

export function route<
  TBody = undefined,
  TQuery = Record<string, string | string[]>,
  TParams extends RouteParams = RouteParams,
>(def: RouteDefinition<TBody, TQuery, TParams>) {
  registerRoute(def as unknown as RegisteredRoute);
  return async (req: NextRequest, segment: { params: Promise<TParams> }): Promise<Response> => {
    const requestId = randomUUID();
    const started = Date.now();
    const { url, path } = urlOf(req);
    const lang = resolveRequestLanguage(url, req.headers);
    const headers = new Headers({ 'X-Request-Id': requestId });
    for (const [k, v] of Object.entries(HELMET_HEADERS)) headers.set(k, v);

    return requestContextStorage.run({ requestId, lang }, async () => {
      let user: RequestUser | undefined;
      let body: unknown;
      let request: Request | undefined;
      let pastGuards = false;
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

        bootstrapServer();
        user = await runGuards({
          req,
          isPublic: !!def.public,
          access: def.access ?? {},
          ip,
          params,
        });
        if (def.guard) {
          const guarded = await def.guard({ req, body, ip });
          if (guarded) user = guarded;
        }
        pastGuards = true;
        request = toServiceRequest({
          method: req.method,
          url,
          headers: req.headers,
          ip,
          routePath: def.path,
          params,
          user: user as unknown as Request['user'],
        });

        // AuditInterceptor wraps validation (pipes) and the handler.
        const audit = startAudit(def.audit, request, user);
        let result: unknown;
        try {
          // The upload interceptor ran inside the audit, before the pipes.
          let files: Record<string, Express.Multer.File[]> = {};
          if (def.multipart && isMultipart(req)) {
            const parsed = await parseMultipart(req, def.multipart);
            body = parsed.body;
            files = parsed.files;
          }
          for (const [name, pipe] of Object.entries(def.params ?? {})) {
            (params as Record<string, unknown>)[name] = pipe(params[name]);
          }
          const validBody = def.body ? await validateDto(def.body, body) : body;
          const validQuery = def.query ? await validateDto(def.query, query) : query;
          result = await def.handler({
            req,
            body: validBody as TBody,
            query: validQuery as TQuery,
            params,
            user,
            ip,
            requestId,
            lang,
            request,
            headers,
            files,
          });
        } catch (err) {
          audit?.failure(err);
          throw err;
        }
        audit?.success(result);
        const status = def.status ?? (req.method === 'POST' ? 201 : 200);
        const response = serialize(result, status, headers);
        finish(req.method, path, response.status, started, user?.id, def.id);
        keepAliveForBackgroundWork();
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
        if (pastGuards) {
          // PerformanceInterceptor: only requests that reached the handler.
          const duration = Date.now() - started;
          logger.error(
            `Request failed: ${req.method} ${path} after ${duration}ms - ${(exception as Error)?.message}`,
            (exception as Error)?.stack,
            'Performance'
          );
        }
        keepAliveForBackgroundWork();
        return new Response(JSON.stringify(errorBody), { status, headers });
      }
    });
  };
}

/**
 * Work started by the request and not awaited (event listeners, audit rows,
 * notifications) must finish even though the response is sent: on Vercel the
 * function stays alive until it settles (Next's `after()`).
 */
function keepAliveForBackgroundWork(): void {
  const work = async () => {
    await settleEvents();
    await inject(AuditService).flush();
  };
  try {
    after(work);
  } catch {
    // Outside a Next request (tests): let it run on its own.
    void work();
  }
}

function finish(
  method: string,
  path: string,
  status: number,
  started: number,
  userId: string | undefined,
  routeId: string
) {
  const duration = Date.now() - started;
  logger.logHttpRequest(method, path, status, duration, userId);
  if (duration > SLOW_REQUEST_MS) {
    logger.warn(`Slow request detected: ${method} ${path} took ${duration}ms`, 'Performance');
  }
  // PerformanceInterceptor: request duration metric when monitoring is on.
  if (config.get<boolean>('monitoring.enableMetrics', false)) {
    const [controller, handler] = routeId.split('.');
    captureSentryMetric('http.request.duration', duration, 'millisecond', {
      method,
      route: path.split('?')[0],
      controller,
      handler,
    });
  }
}
