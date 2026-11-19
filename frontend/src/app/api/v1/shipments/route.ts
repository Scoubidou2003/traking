import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { ShipmentsService } from '@/server/modules/shipments/shipments.service';
import {
  CreateShipmentDto,
  ListShipmentsQueryDto,
} from '@/server/modules/shipments/dto/shipments.dto';

/** GET /api/v1/shipments — backend: ShipmentsController.list. */
export const GET = route<undefined, ListShipmentsQueryDto>({
  id: 'ShipmentsController.list',
  method: 'GET',
  path: '/api/v1/shipments',
  access: { permissions: [P.SHIPMENTS_READ] },
  query: ListShipmentsQueryDto,
  doc: { tag: 'Shipments' },
  handler: ({ query, user }) => inject(ShipmentsService).list(query, user!),
});

/** POST /api/v1/shipments — backend: ShipmentsController.create. */
export const POST = route<CreateShipmentDto>({
  id: 'ShipmentsController.create',
  method: 'POST',
  path: '/api/v1/shipments',
  access: { permissions: [P.SHIPMENTS_CREATE] },
  body: CreateShipmentDto,
  doc: { tag: 'Shipments' },
  handler: ({ body, user }) => inject(ShipmentsService).create(body, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
