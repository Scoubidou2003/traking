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
