import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { UsersService } from '@/server/modules/users/users.service';
import { UpdateUserDto } from '@/server/modules/users/dto/user-management.dto';
import { AuditAction } from '@/server/modules/audit/audit-actions';

/** GET /api/v1/users/:id — backend: UsersController.findOne. */
export const GET = route({
  id: 'UsersController.findOne',
  method: 'GET',
  path: '/api/v1/users/:id',
  access: { permissions: ['users:read'] },
  params: { id: parseUUID },
  doc: { tag: 'Users' },
  handler: ({ params }) => inject(UsersService).findOne(params.id as string),
});

/** PATCH /api/v1/users/:id — backend: UsersController.update. */
export const PATCH = route<UpdateUserDto>({
  id: 'UsersController.update',
  method: 'PATCH',
  path: '/api/v1/users/:id',
  access: { permissions: ['users:update'] },
  params: { id: parseUUID },
  body: UpdateUserDto,
  doc: { tag: 'Users' },
  handler: ({ params, body, user }) =>
    inject(UsersService).update(params.id as string, body, user!),
});

/** DELETE /api/v1/users/:id — backend: UsersController.remove. */
export const DELETE = route({
  id: 'UsersController.remove',
  method: 'DELETE',
  path: '/api/v1/users/:id',
  access: { permissions: ['users:delete'] },
  audit: { action: AuditAction.ACCOUNT_DELETED, resource: 'account' },
  status: 204,
  params: { id: parseUUID },
  doc: { tag: 'Users' },
  handler: async ({ params, user }) => {
    await inject(UsersService).hardDelete(params.id as string, user!);
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
