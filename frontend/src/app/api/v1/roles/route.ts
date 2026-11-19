import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { RolesService } from '@/server/modules/roles/roles.service';
import { PaginationDto } from '@/server/common/dto/pagination.dto';
import { CreateRoleDto } from '@/server/modules/roles/dto/roles.dto';
import { AuditAction } from '@/server/modules/audit/audit-actions';

/** GET /api/v1/roles — backend: RolesController.list. */
export const GET = route<undefined, PaginationDto>({
  id: 'RolesController.list',
  method: 'GET',
  path: '/api/v1/roles',
  access: { permissions: ['roles:read'] },
  query: PaginationDto,
  doc: { tag: 'Roles' },
  handler: ({ query }) => inject(RolesService).list({ page: query.page, limit: query.limit }),
});

/** POST /api/v1/roles — backend: RolesController.create. */
export const POST = route<CreateRoleDto>({
  id: 'RolesController.create',
  method: 'POST',
  path: '/api/v1/roles',
  access: { permissions: ['roles:create'] },
  audit: { action: AuditAction.ROLE_CREATED, resource: 'role' },
  body: CreateRoleDto,
  doc: { tag: 'Roles' },
  handler: ({ body, user }) => inject(RolesService).create(body, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
