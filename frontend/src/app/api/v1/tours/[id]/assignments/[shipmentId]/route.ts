import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { ToursService } from '@/server/modules/tours/tours.service';

/** DELETE /api/v1/tours/:id/assignments/:shipmentId — backend: ToursController.removeStop. */
export const DELETE = route({
  id: 'ToursController.removeStop',
  method: 'DELETE',
  path: '/api/v1/tours/:id/assignments/:shipmentId',
  access: { permissions: [P.TOURS_MANAGE] },
  params: { id: parseUUID, shipmentId: parseUUID },
  doc: { tag: 'Tours' },
  handler: ({ params, user }) =>
    inject(ToursService).removeStop(params.id as string, params.shipmentId as string, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
