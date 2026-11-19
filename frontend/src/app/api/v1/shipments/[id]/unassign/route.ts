import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { ShipmentsService } from '@/server/modules/shipments/shipments.service';
import { UnassignShipmentDto } from '@/server/modules/shipments/dto/unassign-shipment.dto';

/** POST /api/v1/shipments/:id/unassign — backend: ShipmentsController.unassign. */
export const POST = route<UnassignShipmentDto>({
  id: 'ShipmentsController.unassign',
  method: 'POST',
  path: '/api/v1/shipments/:id/unassign',
  access: { permissions: [P.SHIPMENTS_ASSIGN] },
  status: 200,
  params: { id: parseUUID },
  body: UnassignShipmentDto,
  doc: { tag: 'Shipments' },
  handler: ({ params, body, user }) =>
    inject(ShipmentsService).unassign(params.id as string, body.reason, user!),
});
