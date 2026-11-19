import { SetMetadata } from '@/server/core/nest';
import type { AuditActionName } from '@/server/modules/audit/audit-actions';

export const AUDIT_KEY = 'audit:meta';
export const AUDIT_SKIP_KEY = 'audit:skip';

export interface AuditMeta {
  /**
   * Overrides the verb derived from the HTTP method. Use it when the route
   * cannot express the event — `POST /auth/login` is LOGIN or LOGIN_FAILED
   * depending on the outcome, which no derivation can know.
   */
  action?: AuditActionName;
  /** Overrides the resource derived from the path (e.g. 'account' for /users). */
  resource?: string;
  /** Route param holding the resource id, when it is not `:id` or the only param. */
  resourceIdParam?: string;
}

/**
 * Refines the audit entry for a controller method.
 *
 * Auditing is ON by default for every mutating route, with the action and
 * resource derived from the path — this decorator only overrides that. Applying
 * it to a GET also opts that read in, since reads are otherwise skipped.
 *
 * For events that happen mid-service (LOGIN_FAILED before request.user exists)
 * call AuditService.log directly instead.
 */
export const Audit = (meta: AuditMeta = {}): ReturnType<typeof SetMetadata> =>
  SetMetadata(AUDIT_KEY, meta);

/**
 * Excludes a route from the trail.
 *
 * For mutating endpoints that are high-volume and low-value, or that would
 * record a secret in the path. Prefer leaving auditing on.
 */
export const NoAudit = (): ReturnType<typeof SetMetadata> => SetMetadata(AUDIT_SKIP_KEY, true);
