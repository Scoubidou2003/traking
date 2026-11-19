import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { ShipmentsService } from '@/server/modules/shipments/shipments.service';
import { CorrectShipmentDto } from '@/server/modules/shipments/dto/shipments.dto';

/** POST /api/v1/shipments/:id/corrections — backend: ShipmentsController.correct. */
export const POST = route<CorrectShipmentDto>({
  id: 'ShipmentsController.correct',
  method: 'POST',
  path: '/api/v1/shipments/:id/corrections',
  access: { permissions: [P.SHIPMENTS_CORRECT] },
  status: 200,
  params: { id: parseUUID },
  body: CorrectShipmentDto,
  doc: { tag: 'Shipments' },
  handler: ({ params, body, user }) =>
    inject(ShipmentsService).correct(params.id as string, body, user!),
});
