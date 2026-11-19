import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import {
  CreateCustomerDto,
  CustomersService,
  SearchQueryDto,
} from '@/server/modules/customers/customers.service';

/** GET /api/v1/customers — backend: CustomersController.listCustomers. */
export const GET = route<undefined, SearchQueryDto>({
  id: 'CustomersController.listCustomers',
  method: 'GET',
  path: '/api/v1/customers',
  access: { permissions: [P.CUSTOMERS_READ] },
  query: SearchQueryDto,
  doc: { tag: 'Customers' },
  handler: ({ query, user }) => inject(CustomersService).listCustomers(query, user!),
});

/** POST /api/v1/customers — backend: CustomersController.createCustomer. */
export const POST = route<CreateCustomerDto>({
  id: 'CustomersController.createCustomer',
  method: 'POST',
  path: '/api/v1/customers',
  access: { permissions: [P.CUSTOMERS_MANAGE] },
  body: CreateCustomerDto,
  doc: { tag: 'Customers' },
  handler: ({ body, user }) => inject(CustomersService).createCustomer(body, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
