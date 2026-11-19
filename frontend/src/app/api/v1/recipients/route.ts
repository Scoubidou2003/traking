import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { CustomersService, SearchQueryDto } from '@/server/modules/customers/customers.service';
import { RecipientInputDto } from '@/server/modules/shipments/dto/shipments.dto';

/** GET /api/v1/recipients — backend: CustomersController.listRecipients. */
export const GET = route<undefined, SearchQueryDto>({
  id: 'CustomersController.listRecipients',
  method: 'GET',
  path: '/api/v1/recipients',
  access: { permissions: [P.CUSTOMERS_READ] },
  query: SearchQueryDto,
  doc: { tag: 'Customers' },
  handler: ({ query, user }) => inject(CustomersService).listRecipients(query, user!),
});

/** POST /api/v1/recipients — backend: CustomersController.createRecipient. */
export const POST = route<RecipientInputDto>({
  id: 'CustomersController.createRecipient',
  method: 'POST',
  path: '/api/v1/recipients',
  access: { permissions: [P.CUSTOMERS_MANAGE] },
  body: RecipientInputDto,
  doc: { tag: 'Customers' },
  handler: ({ body, user }) => inject(CustomersService).createRecipient(body, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
