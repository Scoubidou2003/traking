import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { ToursService } from '@/server/modules/tours/tours.service';

/** GET /api/v1/tours/:id — backend: ToursController.findOne. */
export const GET = route({
  id: 'ToursController.findOne',
  method: 'GET',
  path: '/api/v1/tours/:id',
  access: { permissions: [P.TOURS_READ] },
  params: { id: parseUUID },
  doc: { tag: 'Tours' },
  handler: ({ params, user }) => inject(ToursService).findOne(params.id as string, user!),
});
