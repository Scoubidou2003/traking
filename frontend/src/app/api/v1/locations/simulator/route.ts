import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { LocationsService } from '@/server/modules/locations/locations.service';

/** GET /api/v1/locations/simulator — backend: LocationsController.simulatorStatus. */
export const GET = route({
  id: 'LocationsController.simulatorStatus',
  method: 'GET',
  path: '/api/v1/locations/simulator',
  access: { permissions: [P.TOURS_MANAGE] },
  doc: { tag: 'Locations' },
  handler: () => ({ enabled: inject(LocationsService).simulatorEnabled }),
});
