import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { MembersService } from '@/server/modules/organizations/members.service';
import { CreateMemberDto } from '@/server/modules/organizations/dto/organizations.dto';

/** GET /api/v1/organizations/current/members — backend: CurrentOrganizationController.listMembers. */
export const GET = route({
  id: 'CurrentOrganizationController.listMembers',
  method: 'GET',
  path: '/api/v1/organizations/current/members',
  access: { permissions: [P.MEMBERS_READ] },
  doc: { tag: 'Organization' },
  handler: ({ user }) => inject(MembersService).list(user!),
});

/** POST /api/v1/organizations/current/members — backend: CurrentOrganizationController.createMember. */
export const POST = route<CreateMemberDto>({
  id: 'CurrentOrganizationController.createMember',
  method: 'POST',
  path: '/api/v1/organizations/current/members',
  access: { permissions: [P.MEMBERS_MANAGE] },
  body: CreateMemberDto,
  doc: { tag: 'Organization' },
  handler: ({ body, user }) => inject(MembersService).create(body, user!),
});
