import { methodNotFound } from '@/server/http/not-found';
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

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
