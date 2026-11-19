import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { ShipmentsService } from '@/server/modules/shipments/shipments.service';

/** GET /api/v1/shipments/:id/events — backend: ShipmentsController.events. */
export const GET = route({
  id: 'ShipmentsController.events',
  method: 'GET',
  path: '/api/v1/shipments/:id/events',
  access: { permissions: [P.SHIPMENTS_READ] },
  params: { id: parseUUID },
  doc: { tag: 'Shipments' },
  handler: ({ params, user }) => inject(ShipmentsService).events(params.id as string, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
