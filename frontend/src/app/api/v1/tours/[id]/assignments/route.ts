import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { ToursService } from '@/server/modules/tours/tours.service';
import { AddStopsDto } from '@/server/modules/tours/dto/tours.dto';

/** POST /api/v1/tours/:id/assignments — backend: ToursController.addStops. */
export const POST = route<AddStopsDto>({
  id: 'ToursController.addStops',
  method: 'POST',
  path: '/api/v1/tours/:id/assignments',
  access: { permissions: [P.TOURS_MANAGE] },
  status: 200,
  params: { id: parseUUID },
  body: AddStopsDto,
  doc: { tag: 'Tours' },
  handler: ({ params, body, user }) =>
    inject(ToursService).addStops(params.id as string, body, user!),
});
