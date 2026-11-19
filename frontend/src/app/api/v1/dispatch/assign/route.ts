import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { DispatchService } from '@/server/modules/dispatch/dispatch.service';
import { AssignDto } from '@/server/modules/dispatch/dto/http.dto';

/** POST /api/v1/dispatch/assign — backend: DispatchController.assign. */
export const POST = route<AssignDto>({
  id: 'DispatchController.assign',
  method: 'POST',
  path: '/api/v1/dispatch/assign',
  access: { permissions: [P.TOURS_MANAGE] },
  status: 200,
  body: AssignDto,
  doc: { tag: 'Dispatch' },
  handler: ({ body, user }) =>
    inject(DispatchService).assign(body.shipmentIds, body.courierId, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
