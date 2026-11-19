import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { UsersService } from '@/server/modules/users/users.service';
import { SetUserRolesDto } from '@/server/modules/users/dto/user-management.dto';
import { AuditAction } from '@/server/modules/audit/audit-actions';

/** PUT /api/v1/users/:id/roles — backend: UsersController.setRoles. */
export const PUT = route<SetUserRolesDto>({
  id: 'UsersController.setRoles',
  method: 'PUT',
  path: '/api/v1/users/:id/roles',
  access: { permissions: ['roles:assign'] },
  audit: { action: AuditAction.ROLE_GRANTED, resource: 'account' },
  params: { id: parseUUID },
  body: SetUserRolesDto,
  doc: { tag: 'Users' },
  handler: ({ params, body, user }) =>
    inject(UsersService).setRoles(params.id as string, body, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const POST = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
