import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { ToursService } from '@/server/modules/tours/tours.service';
import { CreateTourDto, ListToursQueryDto } from '@/server/modules/tours/dto/tours.dto';

/** GET /api/v1/tours — backend: ToursController.list. */
export const GET = route<undefined, ListToursQueryDto>({
  id: 'ToursController.list',
  method: 'GET',
  path: '/api/v1/tours',
  access: { permissions: [P.TOURS_READ] },
  query: ListToursQueryDto,
  doc: { tag: 'Tours' },
  handler: ({ query, user }) => inject(ToursService).list(query, user!),
});

/** POST /api/v1/tours — backend: ToursController.create. */
export const POST = route<CreateTourDto>({
  id: 'ToursController.create',
  method: 'POST',
  path: '/api/v1/tours',
  access: { permissions: [P.TOURS_MANAGE] },
  body: CreateTourDto,
  doc: { tag: 'Tours' },
  handler: ({ body, user }) => inject(ToursService).create(body, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
