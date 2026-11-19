import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { ToursService } from '@/server/modules/tours/tours.service';

/** GET /api/v1/couriers/me/tours/:id — backend: ToursController.courierTour. */
export const GET = route({
  id: 'ToursController.courierTour',
  method: 'GET',
  path: '/api/v1/couriers/me/tours/:id',
  access: { permissions: [P.COURIER_SELF] },
  params: { id: parseUUID },
  doc: { tag: 'Tours' },
  handler: ({ params, user }) => inject(ToursService).courierTour(params.id as string, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
