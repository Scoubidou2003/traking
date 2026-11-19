import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { LocationsService } from '@/server/modules/locations/locations.service';

/** GET /api/v1/tours/:id/trace — backend: LocationsController.trace. */
export const GET = route({
  id: 'LocationsController.trace',
  method: 'GET',
  path: '/api/v1/tours/:id/trace',
  access: { permissions: [P.LOCATIONS_HISTORY] },
  params: { id: parseUUID },
  doc: { tag: 'Locations' },
  handler: ({ params, user }) => inject(LocationsService).tourTrace(params.id as string, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
