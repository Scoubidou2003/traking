import { delegateTo, methodNotFound } from '@/server/http/not-found';
import * as dynamicRoute from '../[id]/route';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { CouriersService } from '@/server/modules/couriers/couriers.service';

/** GET /api/v1/couriers/me — backend: CouriersController.me. */
export const GET = route({
  id: 'CouriersController.me',
  method: 'GET',
  path: '/api/v1/couriers/me',
  access: { permissions: [P.COURIER_SELF] },
  doc: { tag: 'Couriers' },
  handler: ({ user }) => inject(CouriersService).me(user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405), or
// the dynamic sibling route, as Express fell through to it.
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = delegateTo(dynamicRoute.PATCH, 'id', 'me');
export const DELETE = methodNotFound;
