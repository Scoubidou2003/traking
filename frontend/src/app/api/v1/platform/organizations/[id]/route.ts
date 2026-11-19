import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { OrganizationsService } from '@/server/modules/organizations/organizations.service';

/** GET /api/v1/platform/organizations/:id — backend: PlatformController.findOne. */
export const GET = route({
  id: 'PlatformController.findOne',
  method: 'GET',
  path: '/api/v1/platform/organizations/:id',
  access: { permissions: ['tenants:read'] },
  params: { id: parseUUID },
  doc: { tag: 'Platform' },
  handler: ({ params }) => inject(OrganizationsService).findOne(params.id as string),
});
