import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { MfaService } from '@/server/modules/auth/services/mfa.service';

/** GET /api/v1/auth/mfa — backend: AuthController.mfaStatus. */
export const GET = route({
  id: 'AuthController.mfaStatus',
  method: 'GET',
  path: '/api/v1/auth/mfa',
  access: { authenticated: true },
  throttle: { limit: 10, ttl: 60_000 },
  doc: { tag: 'Authentication', summary: 'Two-factor authentication status' },
  handler: ({ user }) => inject(MfaService).getStatus(user!.id, user!.rank),
});
