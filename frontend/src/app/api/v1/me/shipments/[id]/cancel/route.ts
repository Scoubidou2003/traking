import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { CustomerSpaceService } from '@/server/modules/public-services/customer-space.service';

/** POST /api/v1/me/shipments/:id/cancel — backend: CustomerSpaceController.cancel. */
export const POST = route({
  id: 'CustomerSpaceController.cancel',
  method: 'POST',
  path: '/api/v1/me/shipments/:id/cancel',
  access: { permissions: [P.CUSTOMER_SELF] },
  status: 200,
  params: { id: parseUUID },
  doc: { tag: 'Customer space' },
  handler: ({ params, user }) =>
    inject(CustomerSpaceService).cancelMine(params.id as string, user!),
});
