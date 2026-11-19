import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { CouriersService } from '@/server/modules/couriers/couriers.service';
import { UpdateCourierDto } from '@/server/modules/couriers/dto/couriers.dto';

/** GET /api/v1/couriers/:id — backend: CouriersController.findOne. */
export const GET = route({
  id: 'CouriersController.findOne',
  method: 'GET',
  path: '/api/v1/couriers/:id',
  access: { permissions: [P.COURIERS_READ] },
  params: { id: parseUUID },
  doc: { tag: 'Couriers' },
  handler: ({ params, user }) => inject(CouriersService).findOne(params.id as string, user!),
});

/** PATCH /api/v1/couriers/:id — backend: CouriersController.update. */
export const PATCH = route<UpdateCourierDto>({
  id: 'CouriersController.update',
  method: 'PATCH',
  path: '/api/v1/couriers/:id',
  access: { permissions: [P.COURIERS_MANAGE] },
  params: { id: parseUUID },
  body: UpdateCourierDto,
  doc: { tag: 'Couriers' },
  handler: ({ params, body, user }) =>
    inject(CouriersService).update(params.id as string, body, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const DELETE = methodNotFound;
