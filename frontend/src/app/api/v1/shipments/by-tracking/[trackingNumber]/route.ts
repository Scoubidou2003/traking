import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { ShipmentsService } from '@/server/modules/shipments/shipments.service';

/** GET /api/v1/shipments/by-tracking/:trackingNumber — backend: ShipmentsController.byTracking. */
export const GET = route({
  id: 'ShipmentsController.byTracking',
  method: 'GET',
  path: '/api/v1/shipments/by-tracking/:trackingNumber',
  access: { permissions: [P.SHIPMENTS_READ] },
  doc: { tag: 'Shipments' },
  handler: ({ params, user }) =>
    inject(ShipmentsService).findByTrackingNumber(params.trackingNumber as string, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
