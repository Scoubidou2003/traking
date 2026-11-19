import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { OrganizationsService } from '@/server/modules/organizations/organizations.service';

/** GET /api/v1/platform/stats — backend: PlatformController.stats. */
export const GET = route({
  id: 'PlatformController.stats',
  method: 'GET',
  path: '/api/v1/platform/stats',
  access: { permissions: ['tenants:read'] },
  doc: { tag: 'Platform' },
  handler: () => inject(OrganizationsService).platformStats(),
});
