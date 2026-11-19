import { RequestUser } from '@/server/common/authz/types';

/**
 * Tenant-scoping helper (scaffold).
 *
 * Returns the Prisma `where` fragment that limits a query to the caller's
 * tenant: `{}` for SYSTEM operators (cross-tenant) or `{ tenantId }` for a
 * MEMBER. Apply it to tenant-owned queries, e.g.:
 *
 *   this.prisma.file.findMany({ where: { ...tenantScope(user), deletedAt: null } })
 *
 * NOTE: enforcement is NOT yet wired across every query — this is the seam.
 * Full row-level isolation (a Prisma client extension that injects tenantId on
 * every model) is the documented next step. Search for `TENANT-SCOPE:` markers.
 */
export function tenantScope(user: Pick<RequestUser, 'type' | 'tenantId'>): { tenantId?: string } {
  if (user.type === 'SYSTEM' || !user.tenantId) return {};
  return { tenantId: user.tenantId };
}
