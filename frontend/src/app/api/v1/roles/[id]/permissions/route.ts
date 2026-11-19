import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { RolesService } from '@/server/modules/roles/roles.service';
import { SetRolePermissionsDto } from '@/server/modules/roles/dto/roles.dto';
import { AuditAction } from '@/server/modules/audit/audit-actions';

/** PUT /api/v1/roles/:id/permissions — backend: RolesController.setPermissions. */
export const PUT = route<SetRolePermissionsDto>({
  id: 'RolesController.setPermissions',
  method: 'PUT',
  path: '/api/v1/roles/:id/permissions',
  access: { permissions: ['permissions:assign'] },
  audit: { action: AuditAction.PERMISSION_ASSIGNED, resource: 'role' },
  params: { id: parseUUID },
  body: SetRolePermissionsDto,
  doc: { tag: 'Roles' },
  handler: ({ params, body, user }) =>
    inject(RolesService).setPermissions(params.id as string, body, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const POST = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
