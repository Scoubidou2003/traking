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
