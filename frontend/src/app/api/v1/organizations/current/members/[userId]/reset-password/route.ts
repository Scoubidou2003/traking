import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { MembersService } from '@/server/modules/organizations/members.service';

/** POST /api/v1/organizations/current/members/:userId/reset-password — backend: CurrentOrganizationController.resetPassword. */
export const POST = route({
  id: 'CurrentOrganizationController.resetPassword',
  method: 'POST',
  path: '/api/v1/organizations/current/members/:userId/reset-password',
  access: { permissions: [P.MEMBERS_MANAGE] },
  status: 200,
  params: { userId: parseUUID },
  doc: { tag: 'Organization' },
  handler: ({ params, user }) =>
    inject(MembersService).resetPassword(params.userId as string, user!),
});
