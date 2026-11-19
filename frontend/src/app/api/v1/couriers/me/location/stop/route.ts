import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { LocationsService, TourTrackingDto } from '@/server/modules/locations/locations.service';

/** POST /api/v1/couriers/me/location/stop — backend: LocationsController.stop. */
export const POST = route<TourTrackingDto>({
  id: 'LocationsController.stop',
  method: 'POST',
  path: '/api/v1/couriers/me/location/stop',
  access: { permissions: [P.COURIER_SELF] },
  status: 200,
  body: TourTrackingDto,
  doc: { tag: 'Locations' },
  handler: ({ body, user }) => inject(LocationsService).setTracking(body, user!, false),
});
