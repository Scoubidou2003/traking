import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { projectUser } from '@/server/modules/auth/auth.http';

/** GET /api/v1/auth/me — backend: AuthController.me. */
export const GET = route({
  id: 'AuthController.me',
  method: 'GET',
  path: '/api/v1/auth/me',
  access: { authenticated: true },
  throttle: { limit: 60, ttl: 60_000 },
  doc: { tag: 'Authentication', summary: 'The signed-in account' },
  handler: ({ user }) => projectUser(user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
