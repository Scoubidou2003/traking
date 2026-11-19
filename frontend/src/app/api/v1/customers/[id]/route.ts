import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { CustomersService, UpdateCustomerDto } from '@/server/modules/customers/customers.service';

/** GET /api/v1/customers/:id — backend: CustomersController.findCustomer. */
export const GET = route({
  id: 'CustomersController.findCustomer',
  method: 'GET',
  path: '/api/v1/customers/:id',
  access: { permissions: [P.CUSTOMERS_READ] },
  params: { id: parseUUID },
  doc: { tag: 'Customers' },
  handler: ({ params, user }) => inject(CustomersService).findCustomer(params.id as string, user!),
});

/** PATCH /api/v1/customers/:id — backend: CustomersController.updateCustomer. */
export const PATCH = route<UpdateCustomerDto>({
  id: 'CustomersController.updateCustomer',
  method: 'PATCH',
  path: '/api/v1/customers/:id',
  access: { permissions: [P.CUSTOMERS_MANAGE] },
  params: { id: parseUUID },
  body: UpdateCustomerDto,
  doc: { tag: 'Customers' },
  handler: ({ params, body, user }) =>
    inject(CustomersService).updateCustomer(params.id as string, body, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const DELETE = methodNotFound;
