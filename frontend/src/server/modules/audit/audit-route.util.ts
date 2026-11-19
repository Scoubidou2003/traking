import { Request } from '@/server/http/request';
import { AuditAction } from '@/server/modules/audit/audit-actions';

/** What a route tells us about the action being performed. */
export interface DerivedAuditTarget {
  action: string;
  resource?: string;
  resourceId?: string;
}

/**
 * HTTP verb to audit action. GET is included so an explicitly-audited read
 * still derives a sensible verb, but reads are NOT audited by default — see
 * {@link isAuditableByDefault}.
 */
const METHOD_ACTION: Record<string, string> = {
  POST: AuditAction.CREATE,
  PUT: AuditAction.UPDATE,
  PATCH: AuditAction.UPDATE,
  DELETE: AuditAction.DELETE,
  GET: AuditAction.READ,
};

/**
 * Path segments that name no resource. Stripping them stops every resource
 * being recorded as "api" or "v1".
 */
const IGNORED_SEGMENTS = new Set(['api', 'admin']);

/** `v1`, `v2`… — the URI version segment. */
const VERSION_SEGMENT = /^v\d+$/i;

/**
 * Only mutations are audited without an explicit `@Audit()`.
 *
 * Auditing every GET would bury real changes under read traffic and grow the
 * table by orders of magnitude. A read worth recording opts in explicitly, the
 * way the log-archive download does.
 */
export function isAuditableByDefault(method: string): boolean {
  return method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
}

/**
 * Derives the audit target from the request route.
 *
 * `DELETE /api/v1/users/:id` → `{ action: 'DELETE', resource: 'users', resourceId: <id> }`
 *
 * The resource is the first meaningful path segment, so nested routes report
 * their owning resource (`/features/definitions/:key/overrides` → `features`).
 * The id is taken from the route params — `id` by preference, otherwise the
 * only param, so `:key` and `:userId` work without configuration.
 *
 * Returns the raw segment verbatim (`users`, not `user`): it matches the route,
 * which keeps the trail greppable against the API surface. Override it with
 * `@Audit({ resource: 'account' })` where a different label reads better.
 */
export function deriveAuditTarget(request: Request): DerivedAuditTarget {
  const method = request.method.toUpperCase();
  const action = METHOD_ACTION[method] ?? method;

  // `route.path` is the pattern ('/users/:id'); fall back to the concrete URL
  // when the handler was reached without a matched route object.
  const pattern = (request.route as { path?: string } | undefined)?.path;
  const path = pattern ?? request.path ?? '';

  const segments = path
    .split('/')
    .filter(Boolean)
    .filter(segment => !segment.startsWith(':'))
    .filter(segment => !VERSION_SEGMENT.test(segment))
    .filter(segment => !IGNORED_SEGMENTS.has(segment.toLowerCase()));

  const resource = segments[0];
  return { action, resource, resourceId: extractResourceId(request) };
}

/**
 * Best-effort id for the affected row.
 *
 * Prefers `:id`, then a lone param whatever its name, so `/settings/:key` and
 * `/overrides/:userId` are covered. With several params there is no way to know
 * which identifies the subject, so nothing is guessed — a route like that
 * should name its param via `@Audit({ resourceIdParam })`.
 */
export function extractResourceId(request: Request, preferredParam?: string): string | undefined {
  const params = (request.params ?? {}) as Record<string, string>;
  if (preferredParam) return params[preferredParam];
  if (params.id) return params.id;

  const names = Object.keys(params);
  return names.length === 1 ? params[names[0]] : undefined;
}

/**
 * Recovers the resource id from a handler's response.
 *
 * A create has no id in the route — it is minted by the handler — so the
 * derived entry would otherwise record the action without saying which row it
 * produced. The created entity is almost always the response body, so its `id`
 * (or `key`, for key-addressed resources like settings and flags) is used as a
 * fallback when the route supplied nothing.
 *
 * Returns undefined for anything that is not a plain object carrying one, so a
 * list response or a raw value never contributes a bogus id.
 */
export function resourceIdFromResponse(response: unknown): string | undefined {
  if (!response || typeof response !== 'object' || Array.isArray(response)) return undefined;
  const body = response as Record<string, unknown>;
  const candidate = body.id ?? body.key;
  return typeof candidate === 'string' ? candidate : undefined;
}
