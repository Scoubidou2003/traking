import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { ShipmentsService } from '@/server/modules/shipments/shipments.service';
import { UpdateShipmentDto } from '@/server/modules/shipments/dto/shipments.dto';

/** GET /api/v1/shipments/:id — backend: ShipmentsController.findOne. */
export const GET = route({
  id: 'ShipmentsController.findOne',
  method: 'GET',
  path: '/api/v1/shipments/:id',
  access: { permissions: [P.SHIPMENTS_READ] },
  params: { id: parseUUID },
  doc: { tag: 'Shipments' },
  handler: ({ params, user }) => inject(ShipmentsService).findOne(params.id as string, user!),
});

/** PATCH /api/v1/shipments/:id — backend: ShipmentsController.update. */
export const PATCH = route<UpdateShipmentDto>({
  id: 'ShipmentsController.update',
  method: 'PATCH',
  path: '/api/v1/shipments/:id',
  access: { permissions: [P.SHIPMENTS_UPDATE] },
  params: { id: parseUUID },
  body: UpdateShipmentDto,
  doc: { tag: 'Shipments' },
  handler: ({ params, body, user }) =>
    inject(ShipmentsService).update(params.id as string, body, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const DELETE = methodNotFound;
