/**
 * The part of Express's `Request` the backend services read (audit trail,
 * request typing). Route handlers build it from the incoming NextRequest with
 * `toServiceRequest`.
 */
export interface Request {
  method: string;
  /** Path without the query string, e.g. /api/v1/shipments/123. */
  path: string;
  /** Path and query, as Express's req.url. */
  url: string;
  /** Matched route pattern, e.g. { path: '/api/v1/shipments/:id' }. */
  route?: { path?: string };
  /** Client address (see http/client-ip.ts). */
  ip?: string;
  /** Request header, case-insensitive (Express's req.get). */
  get(name: string): string | undefined;
  headers: Record<string, string>;
  /** Route parameters (Express's req.params). */
  params: Record<string, string>;
  user?: { id: string; [key: string]: unknown };
}

export function toServiceRequest(input: {
  method: string;
  url: URL;
  headers: Headers;
  ip?: string;
  routePath?: string;
  params?: Record<string, string | string[]>;
  user?: { id: string; [key: string]: unknown };
}): Request {
  const params: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.params ?? {}))
    params[k] = Array.isArray(v) ? v.join('/') : v;
  const headers: Record<string, string> = {};
  input.headers.forEach((value, key) => {
    headers[key] = value;
  });
  return {
    method: input.method,
    path: input.url.pathname,
    url: `${input.url.pathname}${input.url.search}`,
    route: input.routePath ? { path: input.routePath } : undefined,
    ip: input.ip,
    get: name => input.headers.get(name) ?? undefined,
    headers,
    params,
    user: input.user,
  };
}
