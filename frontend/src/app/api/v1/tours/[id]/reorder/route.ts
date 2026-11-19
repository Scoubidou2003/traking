import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { ToursService } from '@/server/modules/tours/tours.service';
import { ReorderStopsDto } from '@/server/modules/tours/dto/tours.dto';

/** POST /api/v1/tours/:id/reorder — backend: ToursController.reorder. */
export const POST = route<ReorderStopsDto>({
  id: 'ToursController.reorder',
  method: 'POST',
  path: '/api/v1/tours/:id/reorder',
  access: { permissions: [P.TOURS_MANAGE] },
  status: 200,
  params: { id: parseUUID },
  body: ReorderStopsDto,
  doc: { tag: 'Tours' },
  handler: ({ params, body, user }) =>
    inject(ToursService).reorder(params.id as string, body, user!),
});
