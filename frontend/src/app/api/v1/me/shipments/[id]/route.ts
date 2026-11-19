import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { CustomerSpaceService } from '@/server/modules/public-services/customer-space.service';

/** GET /api/v1/me/shipments/:id — backend: CustomerSpaceController.findOne. */
export const GET = route({
  id: 'CustomerSpaceController.findOne',
  method: 'GET',
  path: '/api/v1/me/shipments/:id',
  access: { permissions: [P.CUSTOMER_SELF] },
  params: { id: parseUUID },
  doc: { tag: 'Customer space' },
  handler: ({ params, user }) => inject(CustomerSpaceService).findMine(params.id as string, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
