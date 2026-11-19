import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { DispatchService } from '@/server/modules/dispatch/dispatch.service';

/** GET /api/v1/dispatch/tours/:id/route — backend: DispatchController.route. */
export const GET = route({
  id: 'DispatchController.route',
  method: 'GET',
  path: '/api/v1/dispatch/tours/:id/route',
  access: { permissions: [P.TOURS_READ] },
  throttle: { limit: 60, ttl: 60_000 },
  params: { id: parseUUID },
  doc: { tag: 'Dispatch' },
  handler: ({ params, user }) => inject(DispatchService).route(params.id as string, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
