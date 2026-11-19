import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { MembersService } from '@/server/modules/organizations/members.service';
import { UpdateMemberDto } from '@/server/modules/organizations/dto/organizations.dto';

/** PATCH /api/v1/organizations/current/members/:userId — backend: CurrentOrganizationController.updateMember. */
export const PATCH = route<UpdateMemberDto>({
  id: 'CurrentOrganizationController.updateMember',
  method: 'PATCH',
  path: '/api/v1/organizations/current/members/:userId',
  access: { permissions: [P.MEMBERS_MANAGE] },
  params: { userId: parseUUID },
  body: UpdateMemberDto,
  doc: { tag: 'Organization' },
  handler: ({ params, body, user }) =>
    inject(MembersService).update(params.userId as string, body, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const DELETE = methodNotFound;
