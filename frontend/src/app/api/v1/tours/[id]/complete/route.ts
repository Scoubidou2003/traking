import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { ToursService } from '@/server/modules/tours/tours.service';

/** POST /api/v1/tours/:id/complete — backend: ToursController.complete. */
export const POST = route({
  id: 'ToursController.complete',
  method: 'POST',
  path: '/api/v1/tours/:id/complete',
  access: { permissions: [P.COURIER_SELF] },
  status: 200,
  params: { id: parseUUID },
  doc: { tag: 'Tours' },
  handler: ({ params, user }) => inject(ToursService).complete(params.id as string, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
