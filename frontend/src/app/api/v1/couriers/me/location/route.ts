import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { LocationsService, ReportLocationDto } from '@/server/modules/locations/locations.service';

/** POST /api/v1/couriers/me/location — backend: LocationsController.report. */
export const POST = route<ReportLocationDto>({
  id: 'LocationsController.report',
  method: 'POST',
  path: '/api/v1/couriers/me/location',
  access: { permissions: [P.COURIER_SELF] },
  throttle: { limit: 20, ttl: 60_000 },
  status: 200,
  body: ReportLocationDto,
  doc: { tag: 'Locations' },
  handler: ({ body, user }) => inject(LocationsService).report(body, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
