import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import {
  LocationsService,
  SimulatePositionDto,
} from '@/server/modules/locations/locations.service';

/** POST /api/v1/tours/:id/simulator/position — backend: LocationsController.simulate. */
export const POST = route<SimulatePositionDto>({
  id: 'LocationsController.simulate',
  method: 'POST',
  path: '/api/v1/tours/:id/simulator/position',
  access: { permissions: [P.TOURS_MANAGE] },
  audit: false,
  throttle: { limit: 90, ttl: 60_000 },
  status: 200,
  params: { id: parseUUID },
  body: SimulatePositionDto,
  doc: { tag: 'Locations' },
  handler: ({ params, body, user }) =>
    inject(LocationsService).simulate(params.id as string, body, user!),
});
