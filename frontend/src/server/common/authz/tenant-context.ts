import { RequestUser } from '@/server/common/authz/types';
import { ForbiddenException } from '@/server/http/exceptions';
import { t } from '@/server/i18n/translate';

/**
 * Tenant boundary for the logistics domain.
 *
 * Unlike `tenantScope` (which widens to "everything" for SYSTEM operators),
 * this is strict: logistics data is only ever read or written inside the
 * caller's own tenant. A platform operator has no tenant and is refused — the
 * platform console works on the tenant registry, never on a company's parcels.
 *
 * The tenant id always comes from the authenticated principal, never from a
 * request parameter, so a forged `organizationId` cannot cross the boundary.
 */
export function requireTenantId(user: Pick<RequestUser, 'tenantId'>): string {
  if (!user.tenantId) {
    throw new ForbiddenException(
      t('common.tenants.contextRequired', 'This operation requires an organization context'),
      'TENANT_CONTEXT_REQUIRED'
    );
  }
  return user.tenantId;
}
