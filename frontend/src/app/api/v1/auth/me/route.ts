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
