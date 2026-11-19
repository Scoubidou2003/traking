import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { CustomersService } from '@/server/modules/customers/customers.service';

/** POST /api/v1/recipients/:id/anonymize — backend: CustomersController.anonymize. */
export const POST = route({
  id: 'CustomersController.anonymize',
  method: 'POST',
  path: '/api/v1/recipients/:id/anonymize',
  access: { permissions: [P.ORG_MANAGE] },
  status: 204,
  params: { id: parseUUID },
  doc: { tag: 'Customers' },
  handler: async ({ params, user }) => {
    await inject(CustomersService).anonymizeRecipient(params.id as string, user!);
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
