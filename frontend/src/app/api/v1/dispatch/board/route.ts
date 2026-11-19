import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { DispatchService } from '@/server/modules/dispatch/dispatch.service';

/** GET /api/v1/dispatch/board — backend: DispatchController.board. */
export const GET = route({
  id: 'DispatchController.board',
  method: 'GET',
  path: '/api/v1/dispatch/board',
  access: { permissions: [P.TOURS_READ, P.SHIPMENTS_READ] },
  doc: { tag: 'Dispatch' },
  handler: ({ user }) => inject(DispatchService).board(user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
