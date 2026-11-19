import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { CustomersService } from '@/server/modules/customers/customers.service';
import { UpdateRecipientDto } from '@/server/modules/shipments/dto/shipments.dto';

/** PATCH /api/v1/recipients/:id — backend: CustomersController.updateRecipient. */
export const PATCH = route<UpdateRecipientDto>({
  id: 'CustomersController.updateRecipient',
  method: 'PATCH',
  path: '/api/v1/recipients/:id',
  access: { permissions: [P.CUSTOMERS_MANAGE] },
  params: { id: parseUUID },
  body: UpdateRecipientDto,
  doc: { tag: 'Customers' },
  handler: ({ params, body, user }) =>
    inject(CustomersService).updateRecipient(params.id as string, body, user!),
});
