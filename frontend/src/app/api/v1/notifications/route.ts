import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { NotificationsService } from '@/server/modules/notifications/notifications.service';
import { PaginationDto } from '@/server/common/dto/pagination.dto';

/** GET /api/v1/notifications — backend: NotificationsController.list. */
export const GET = route<undefined, PaginationDto>({
  id: 'NotificationsController.list',
  method: 'GET',
  path: '/api/v1/notifications',
  access: { permissions: [P.ORG_MANAGE] },
  query: PaginationDto,
  doc: { tag: 'Notifications' },
  handler: ({ query, user }) => inject(NotificationsService).list(user!, query.page, query.limit),
});
