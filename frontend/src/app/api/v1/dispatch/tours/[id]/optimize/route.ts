import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { DispatchService } from '@/server/modules/dispatch/dispatch.service';

/** POST /api/v1/dispatch/tours/:id/optimize — backend: DispatchController.optimize. */
export const POST = route({
  id: 'DispatchController.optimize',
  method: 'POST',
  path: '/api/v1/dispatch/tours/:id/optimize',
  access: { permissions: [P.TOURS_MANAGE] },
  throttle: { limit: 20, ttl: 60_000 },
  status: 200,
  params: { id: parseUUID },
  doc: { tag: 'Dispatch' },
  handler: ({ params, user }) => inject(DispatchService).optimize(params.id as string, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
