import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { RequestsService } from '@/server/modules/public-services/requests.service';
import { InboxQueryDto } from '@/server/modules/public-services/dto/http.dto';

/** GET /api/v1/requests — backend: RequestsController.inbox. */
export const GET = route<undefined, InboxQueryDto>({
  id: 'RequestsController.inbox',
  method: 'GET',
  path: '/api/v1/requests',
  access: { permissions: [P.REQUESTS_MANAGE] },
  query: InboxQueryDto,
  doc: { tag: 'Requests' },
  handler: ({ query, user }) => inject(RequestsService).organizationInbox(user!, query.status),
});
