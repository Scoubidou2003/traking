import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { DispatchService } from '@/server/modules/dispatch/dispatch.service';

/** POST /api/v1/dispatch/tours/:id/send — backend: DispatchController.send. */
export const POST = route({
  id: 'DispatchController.send',
  method: 'POST',
  path: '/api/v1/dispatch/tours/:id/send',
  access: { permissions: [P.TOURS_MANAGE] },
  status: 200,
  params: { id: parseUUID },
  doc: { tag: 'Dispatch' },
  handler: ({ params, user }) => inject(DispatchService).send(params.id as string, user!),
});
