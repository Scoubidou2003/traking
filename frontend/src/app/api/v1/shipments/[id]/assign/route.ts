import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { ShipmentsService } from '@/server/modules/shipments/shipments.service';
import { AssignShipmentDto } from '@/server/modules/shipments/dto/shipments.dto';

/** POST /api/v1/shipments/:id/assign — backend: ShipmentsController.assign. */
export const POST = route<AssignShipmentDto>({
  id: 'ShipmentsController.assign',
  method: 'POST',
  path: '/api/v1/shipments/:id/assign',
  access: { permissions: [P.SHIPMENTS_ASSIGN] },
  status: 200,
  params: { id: parseUUID },
  body: AssignShipmentDto,
  doc: { tag: 'Shipments' },
  handler: ({ params, body, user }) =>
    inject(ShipmentsService).assign(params.id as string, body, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
