import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { RequestsService } from '@/server/modules/public-services/requests.service';
import { InboxQueryDto } from '@/server/modules/public-services/dto/http.dto';

/** GET /api/v1/platform/requests — backend: RequestsController.platformInbox. */
export const GET = route<undefined, InboxQueryDto>({
  id: 'RequestsController.platformInbox',
  method: 'GET',
  path: '/api/v1/platform/requests',
  access: { permissions: ['tenants:read'] },
  query: InboxQueryDto,
  doc: { tag: 'Requests' },
  handler: ({ query }) => inject(RequestsService).platformInbox(query.status, query.kind),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
