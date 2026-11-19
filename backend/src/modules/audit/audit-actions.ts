/**
 * Known audit action names.
 *
 * `AuditLog.action` is a free-form string, NOT a database enum: the interceptor
 * derives an action from the HTTP route, so a new module is audited as soon as
 * it has routes — nothing to migrate, no enum value to add.
 *
 * These constants exist for the actions a route cannot express, and for call
 * sites that want a stable, greppable name:
 *
 *   - **Derived automatically** — CRUD over HTTP. `DELETE /users/:id` becomes
 *     action `DELETE`, resource `users`, resourceId the `:id` param.
 *   - **Declared explicitly** — semantic events with no 1:1 route, or whose
 *     meaning depends on the outcome. `POST /auth/login` is `LOGIN` on success
 *     and `LOGIN_FAILED` on rejection; no derivation can know that.
 *
 * Adding a name here is optional — passing any string works.
 */
export const AuditAction = {
  // --- Derived verbs, emitted by the route derivation -------------------
  CREATE: 'CREATE',
  READ: 'READ',
  UPDATE: 'UPDATE',
  DELETE: 'DELETE',

  // --- Authentication (outcome-dependent, cannot be derived) ------------
  LOGIN: 'LOGIN',
  LOGIN_FAILED: 'LOGIN_FAILED',
  LOGOUT: 'LOGOUT',
  PASSWORD_CHANGED: 'PASSWORD_CHANGED',
  PASSWORD_RESET_REQUESTED: 'PASSWORD_RESET_REQUESTED',
  PASSWORD_RESET_COMPLETED: 'PASSWORD_RESET_COMPLETED',
  EMAIL_VERIFIED: 'EMAIL_VERIFIED',

  // --- Account lifecycle (distinguishes disable from a plain update) ----
  ACCOUNT_CREATED: 'ACCOUNT_CREATED',
  ACCOUNT_UPDATED: 'ACCOUNT_UPDATED',
  ACCOUNT_DISABLED: 'ACCOUNT_DISABLED',
  ACCOUNT_ENABLED: 'ACCOUNT_ENABLED',
  ACCOUNT_DELETED: 'ACCOUNT_DELETED',
  ADMIN_INVITED: 'ADMIN_INVITED',

  // --- Authorization grants (the grant matters, not the HTTP verb) ------
  ROLE_CREATED: 'ROLE_CREATED',
  ROLE_UPDATED: 'ROLE_UPDATED',
  ROLE_DELETED: 'ROLE_DELETED',
  ROLE_GRANTED: 'ROLE_GRANTED',
  ROLE_REVOKED: 'ROLE_REVOKED',
  PERMISSION_CREATED: 'PERMISSION_CREATED',
  PERMISSION_DELETED: 'PERMISSION_DELETED',
  PERMISSION_ASSIGNED: 'PERMISSION_ASSIGNED',
  PERMISSION_REVOKED: 'PERMISSION_REVOKED',

  // --- Misc -------------------------------------------------------------
  RESOURCE_ACCESSED: 'RESOURCE_ACCESSED',
  FEATURE_FLAG_CREATED: 'FEATURE_FLAG_CREATED',
  FEATURE_FLAG_UPDATED: 'FEATURE_FLAG_UPDATED',
  FEATURE_FLAG_DELETED: 'FEATURE_FLAG_DELETED',
  FEATURE_FLAG_OVERRIDE_SET: 'FEATURE_FLAG_OVERRIDE_SET',
  FEATURE_FLAG_OVERRIDE_REMOVED: 'FEATURE_FLAG_OVERRIDE_REMOVED',
  SYSTEM_SETTING_UPDATED: 'SYSTEM_SETTING_UPDATED',
  SYSTEM_SETTING_DELETED: 'SYSTEM_SETTING_DELETED',
} as const;

/** One of the known names above. */
export type KnownAuditAction = (typeof AuditAction)[keyof typeof AuditAction];

/**
 * What `AuditLog.action` accepts. Deliberately widened to `string`: a module
 * may record an action this file has never heard of, which is the whole point
 * of dropping the enum.
 */
export type AuditActionName = KnownAuditAction | (string & {});

/** The known names, for building filter UIs and validating query params. */
export const KNOWN_AUDIT_ACTIONS: readonly string[] = Object.values(AuditAction);
