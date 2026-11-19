/**
 * Role hierarchy ranks (mirrors the `rank` seeded onto system roles).
 *
 * Authority is rank-based: a user's level is the MAX rank of their roles.
 * Managing a user or granting a role requires a strictly higher rank than the
 * target (see UsersService.assertCanManage / assertRolesAssignable). This is
 * what replaced the old AccountKind-based checks.
 */
export const RoleRank = {
  SYSTEM_ADMIN: 100,
  SUPER_ADMIN: 80,
  ADMIN: 60,
  USER: 10,
} as const;

/** At/above this rank a user is "staff" (privileged): admin invite, MFA, etc. */
export const STAFF_RANK = RoleRank.ADMIN;

/** Max rank across a set of role ranks (0 when none). */
export function maxRank(ranks: number[]): number {
  return ranks.reduce((m, r) => (r > m ? r : m), 0);
}

/**
 * Control-plane permissions (tenants, feature flags, system settings). They are
 * only ever effective for SYSTEM accounts (platform operators): even if a role
 * carrying one is attached to another account type, it is ignored.
 */
export const CONTROL_PLANE_PERMISSIONS: readonly string[] = [
  'features:read',
  'features:manage',
  'tenants:read',
  'tenants:manage',
  'system:settings:read',
  'system:settings:manage',
];
