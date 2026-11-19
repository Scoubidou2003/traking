import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { PermissionsService } from '@/server/modules/permissions/permissions.service';
import { AuditAction } from '@/server/modules/audit/audit-actions';

/** GET /api/v1/permissions/:id — backend: PermissionsController.findOne. */
export const GET = route({
  id: 'PermissionsController.findOne',
  method: 'GET',
  path: '/api/v1/permissions/:id',
  access: { permissions: ['permissions:read'] },
  params: { id: parseUUID },
  doc: { tag: 'Permissions' },
  handler: ({ params }) => inject(PermissionsService).findOne(params.id as string),
});

/** DELETE /api/v1/permissions/:id — backend: PermissionsController.remove. */
export const DELETE = route({
  id: 'PermissionsController.remove',
  method: 'DELETE',
  path: '/api/v1/permissions/:id',
  access: { permissions: ['permissions:delete'] },
  audit: { action: AuditAction.PERMISSION_DELETED, resource: 'permission' },
  status: 204,
  params: { id: parseUUID },
  doc: { tag: 'Permissions' },
  handler: async ({ params }) => {
    await inject(PermissionsService).remove(params.id as string);
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
