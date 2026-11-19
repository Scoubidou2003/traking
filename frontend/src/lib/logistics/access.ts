import type { AuthUser } from '@/types/auth/authUser';

/**
 * UI-side permission checks. They only decide what to SHOW: every route is
 * enforced again by the API (deny-by-default guards + tenant scoping).
 */
export const Perm = {
  ORG_READ: 'org:read',
  ORG_MANAGE: 'org:manage',
  MEMBERS_READ: 'members:read',
  MEMBERS_MANAGE: 'members:manage',
  AGENCIES_READ: 'agencies:read',
  AGENCIES_MANAGE: 'agencies:manage',
  CUSTOMERS_READ: 'customers:read',
  CUSTOMERS_MANAGE: 'customers:manage',
  SHIPMENTS_READ: 'shipments:read',
  SHIPMENTS_CREATE: 'shipments:create',
  SHIPMENTS_UPDATE: 'shipments:update',
  SHIPMENTS_CANCEL: 'shipments:cancel',
  SHIPMENTS_ASSIGN: 'shipments:assign',
  SHIPMENTS_TRANSITION: 'shipments:transition',
  SHIPMENTS_CORRECT: 'shipments:correct',
  SHIPMENTS_EXPORT: 'shipments:export',
  SCANS_CREATE: 'scans:create',
  COURIERS_READ: 'couriers:read',
  COURIERS_MANAGE: 'couriers:manage',
  TOURS_READ: 'tours:read',
  TOURS_MANAGE: 'tours:manage',
  COURIER_SELF: 'courier:self',
  LOCATIONS_READ: 'locations:read',
  LOCATIONS_HISTORY: 'locations:history',
  PROOFS_READ: 'proofs:read',
  DASHBOARD_READ: 'dashboard:read',
  CUSTOMER_SELF: 'customer:self',
  REQUESTS_MANAGE: 'requests:manage',
  AUDIT_READ: 'audit:read',
  PLATFORM_READ: 'tenants:read',
  PLATFORM_MANAGE: 'tenants:manage',
} as const;

export type PermName = (typeof Perm)[keyof typeof Perm];

export function can(user: AuthUser | null | undefined, ...perms: PermName[]): boolean {
  return !!user && perms.every(p => user.permissions.includes(p));
}

export type Space = 'platform' | 'organization' | 'courier' | 'customer';

/** Which space a user lands in after sign-in. */
export function homePathFor(user: AuthUser): string {
  if (user.mustChangePassword) return '/change-password';
  if (user.type === 'SYSTEM' || can(user, Perm.PLATFORM_READ)) return '/platform';
  if (can(user, Perm.COURIER_SELF) && !can(user, Perm.SHIPMENTS_READ)) return '/courier';
  // Dispatchers land on the one-screen dispatch board.
  if (can(user, Perm.TOURS_MANAGE)) return '/dashboard/dispatch';
  if (can(user, Perm.SHIPMENTS_READ) || can(user, Perm.ORG_READ)) return '/dashboard';
  if (can(user, Perm.CUSTOMER_SELF)) return '/compte';
  return '/account';
}

export function canEnter(user: AuthUser, space: Space): boolean {
  switch (space) {
    case 'platform':
      return can(user, Perm.PLATFORM_READ);
    case 'courier':
      return can(user, Perm.COURIER_SELF);
    case 'organization':
      return user.type === 'MEMBER' && can(user, Perm.ORG_READ);
    case 'customer':
      return can(user, Perm.CUSTOMER_SELF);
  }
}
