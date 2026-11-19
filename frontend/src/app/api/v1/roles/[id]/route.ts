import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { RolesService } from '@/server/modules/roles/roles.service';
import { UpdateRoleDto } from '@/server/modules/roles/dto/roles.dto';
import { AuditAction } from '@/server/modules/audit/audit-actions';

/** GET /api/v1/roles/:id — backend: RolesController.findOne. */
export const GET = route({
  id: 'RolesController.findOne',
  method: 'GET',
  path: '/api/v1/roles/:id',
  access: { permissions: ['roles:read'] },
  params: { id: parseUUID },
  doc: { tag: 'Roles' },
  handler: ({ params }) => inject(RolesService).findOne(params.id as string),
});

/** PATCH /api/v1/roles/:id — backend: RolesController.update. */
export const PATCH = route<UpdateRoleDto>({
  id: 'RolesController.update',
  method: 'PATCH',
  path: '/api/v1/roles/:id',
  access: { permissions: ['roles:update'] },
  audit: { action: AuditAction.ROLE_UPDATED, resource: 'role' },
  params: { id: parseUUID },
  body: UpdateRoleDto,
  doc: { tag: 'Roles' },
  handler: ({ params, body }) => inject(RolesService).update(params.id as string, body),
});

/** DELETE /api/v1/roles/:id — backend: RolesController.remove. */
export const DELETE = route({
  id: 'RolesController.remove',
  method: 'DELETE',
  path: '/api/v1/roles/:id',
  access: { permissions: ['roles:delete'] },
  audit: { action: AuditAction.ROLE_DELETED, resource: 'role' },
  status: 204,
  params: { id: parseUUID },
  doc: { tag: 'Roles' },
  handler: async ({ params }) => {
    await inject(RolesService).remove(params.id as string);
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
