import { methodNotFound } from '@/server/http/not-found';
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

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
