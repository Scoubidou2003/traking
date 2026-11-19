import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { CouriersService } from '@/server/modules/couriers/couriers.service';
import { CreateCourierDto } from '@/server/modules/couriers/dto/couriers.dto';

/** GET /api/v1/couriers — backend: CouriersController.list. */
export const GET = route({
  id: 'CouriersController.list',
  method: 'GET',
  path: '/api/v1/couriers',
  access: { permissions: [P.COURIERS_READ] },
  doc: { tag: 'Couriers' },
  handler: ({ user }) => inject(CouriersService).list(user!),
});

/** POST /api/v1/couriers — backend: CouriersController.create. */
export const POST = route<CreateCourierDto>({
  id: 'CouriersController.create',
  method: 'POST',
  path: '/api/v1/couriers',
  access: { permissions: [P.COURIERS_MANAGE] },
  body: CreateCourierDto,
  doc: { tag: 'Couriers' },
  handler: ({ body, user }) => inject(CouriersService).create(body, user!),
});
