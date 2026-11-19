import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { CouriersService } from '@/server/modules/couriers/couriers.service';

/** GET /api/v1/couriers/me/missions/:shipmentId — backend: CouriersController.mission. */
export const GET = route({
  id: 'CouriersController.mission',
  method: 'GET',
  path: '/api/v1/couriers/me/missions/:shipmentId',
  access: { permissions: [P.COURIER_SELF] },
  params: { shipmentId: parseUUID },
  doc: { tag: 'Couriers' },
  handler: ({ params, user }) =>
    inject(CouriersService).mission(params.shipmentId as string, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
