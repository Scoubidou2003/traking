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
