import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { UsersService } from '@/server/modules/users/users.service';
import { AuditAction } from '@/server/modules/audit/audit-actions';

/** POST /api/v1/users/:id/disable — backend: UsersController.disable. */
export const POST = route({
  id: 'UsersController.disable',
  method: 'POST',
  path: '/api/v1/users/:id/disable',
  access: { permissions: ['users:disable'] },
  audit: { action: AuditAction.ACCOUNT_DISABLED, resource: 'account' },
  status: 200,
  params: { id: parseUUID },
  doc: { tag: 'Users' },
  handler: ({ params, user }) => inject(UsersService).disable(params.id as string, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
