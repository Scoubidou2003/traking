import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseEnum, parseInt10 } from '@/server/http/pipes';
import { UsersService } from '@/server/modules/users/users.service';
import { UserType } from '@prisma/client';
import { CreateUserDto } from '@/server/modules/users/dto/user-management.dto';
import { AuditAction } from '@/server/modules/audit/audit-actions';

/** GET /api/v1/users — backend: UsersController.list. */
export const GET = route({
  id: 'UsersController.list',
  method: 'GET',
  path: '/api/v1/users',
  access: { permissions: ['users:read'] },
  doc: { tag: 'Users' },
  handler: ({ query }) => {
    const page = parseInt10(query.page, 1);
    const limit = parseInt10(query.limit, 20);
    const type = parseEnum(UserType, query.type, { optional: true });
    const search = query.search as string | undefined;
    return inject(UsersService).list({ page, limit, type, search });
  },
});

/** POST /api/v1/users — backend: UsersController.create. */
export const POST = route<CreateUserDto>({
  id: 'UsersController.create',
  method: 'POST',
  path: '/api/v1/users',
  access: { permissions: ['users:create'] },
  audit: { action: AuditAction.ACCOUNT_CREATED, resource: 'account' },
  body: CreateUserDto,
  doc: { tag: 'Users' },
  handler: ({ body, user }) => inject(UsersService).create(body, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
