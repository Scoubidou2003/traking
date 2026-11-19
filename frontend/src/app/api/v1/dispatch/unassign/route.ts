import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { DispatchService } from '@/server/modules/dispatch/dispatch.service';
import { UnassignDto } from '@/server/modules/dispatch/dto/http.dto';

/** POST /api/v1/dispatch/unassign — backend: DispatchController.unassign. */
export const POST = route<UnassignDto>({
  id: 'DispatchController.unassign',
  method: 'POST',
  path: '/api/v1/dispatch/unassign',
  access: { permissions: [P.TOURS_MANAGE] },
  status: 200,
  body: UnassignDto,
  doc: { tag: 'Dispatch' },
  handler: ({ body, user }) => inject(DispatchService).unassign(body.shipmentId, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
