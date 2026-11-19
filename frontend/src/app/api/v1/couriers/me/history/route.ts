import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { CouriersService } from '@/server/modules/couriers/couriers.service';

/** GET /api/v1/couriers/me/history — backend: CouriersController.history. */
export const GET = route({
  id: 'CouriersController.history',
  method: 'GET',
  path: '/api/v1/couriers/me/history',
  access: { permissions: [P.COURIER_SELF] },
  doc: { tag: 'Couriers' },
  handler: ({ user }) => inject(CouriersService).history(user!),
});
