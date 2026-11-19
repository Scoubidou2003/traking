import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { CustomerSpaceService } from '@/server/modules/public-services/customer-space.service';

/** GET /api/v1/me/shipments — backend: CustomerSpaceController.list. */
export const GET = route({
  id: 'CustomerSpaceController.list',
  method: 'GET',
  path: '/api/v1/me/shipments',
  access: { permissions: [P.CUSTOMER_SELF] },
  doc: { tag: 'Customer space' },
  handler: ({ user }) => inject(CustomerSpaceService).listMine(user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
