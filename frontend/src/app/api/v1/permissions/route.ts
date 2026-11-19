import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { PermissionsService } from '@/server/modules/permissions/permissions.service';
import { PaginationDto } from '@/server/common/dto/pagination.dto';
import { CreatePermissionDto } from '@/server/modules/permissions/dto/permissions.dto';
import { AuditAction } from '@/server/modules/audit/audit-actions';

/** GET /api/v1/permissions — backend: PermissionsController.list. */
export const GET = route<undefined, PaginationDto>({
  id: 'PermissionsController.list',
  method: 'GET',
  path: '/api/v1/permissions',
  access: { permissions: ['permissions:read'] },
  query: PaginationDto,
  doc: { tag: 'Permissions' },
  handler: ({ query }) => inject(PermissionsService).list({ page: query.page, limit: query.limit }),
});

/** POST /api/v1/permissions — backend: PermissionsController.create. */
export const POST = route<CreatePermissionDto>({
  id: 'PermissionsController.create',
  method: 'POST',
  path: '/api/v1/permissions',
  access: { permissions: ['permissions:create'] },
  audit: { action: AuditAction.PERMISSION_CREATED, resource: 'permission' },
  body: CreatePermissionDto,
  doc: { tag: 'Permissions' },
  handler: ({ body }) => inject(PermissionsService).create(body),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
