import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { ShipmentsService } from '@/server/modules/shipments/shipments.service';
import { CancelShipmentDto } from '@/server/modules/shipments/dto/shipments.dto';

/** POST /api/v1/shipments/:id/cancel — backend: ShipmentsController.cancel. */
export const POST = route<CancelShipmentDto>({
  id: 'ShipmentsController.cancel',
  method: 'POST',
  path: '/api/v1/shipments/:id/cancel',
  access: { permissions: [P.SHIPMENTS_CANCEL] },
  status: 200,
  params: { id: parseUUID },
  body: CancelShipmentDto,
  doc: { tag: 'Shipments' },
  handler: ({ params, body, user }) =>
    inject(ShipmentsService).cancel(params.id as string, body, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
