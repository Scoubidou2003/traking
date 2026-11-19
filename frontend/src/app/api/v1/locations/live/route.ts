import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { LocationsService } from '@/server/modules/locations/locations.service';

/** GET /api/v1/locations/live — backend: LocationsController.live. */
export const GET = route({
  id: 'LocationsController.live',
  method: 'GET',
  path: '/api/v1/locations/live',
  access: { permissions: [P.LOCATIONS_READ] },
  doc: { tag: 'Locations' },
  handler: ({ user }) => inject(LocationsService).live(user!),
});
