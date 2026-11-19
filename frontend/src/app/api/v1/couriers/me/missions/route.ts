import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { CouriersService } from '@/server/modules/couriers/couriers.service';

/** GET /api/v1/couriers/me/missions — backend: CouriersController.missions. */
export const GET = route({
  id: 'CouriersController.missions',
  method: 'GET',
  path: '/api/v1/couriers/me/missions',
  access: { permissions: [P.COURIER_SELF] },
  doc: { tag: 'Couriers' },
  handler: ({ user }) => inject(CouriersService).missions(user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
