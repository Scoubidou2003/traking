import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { RequestsService } from '@/server/modules/public-services/requests.service';
import { HandleRequestDto } from '@/server/modules/public-services/dto/http.dto';

/** PATCH /api/v1/requests/delivery/:id — backend: RequestsController.handleDelivery. */
export const PATCH = route<HandleRequestDto>({
  id: 'RequestsController.handleDelivery',
  method: 'PATCH',
  path: '/api/v1/requests/delivery/:id',
  access: { permissions: [P.REQUESTS_MANAGE] },
  params: { id: parseUUID },
  body: HandleRequestDto,
  doc: { tag: 'Requests' },
  handler: ({ params, body, user }) =>
    inject(RequestsService).handleDelivery(params.id as string, body.status, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const DELETE = methodNotFound;
