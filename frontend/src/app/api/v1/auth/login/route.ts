import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { localAuthenticate } from '@/server/auth/local';
import { AuthSessionService } from '@/server/modules/auth/services/auth-session.service';
import { projectUser, requestContext, setRefreshCookie } from '@/server/modules/auth/auth.http';

/** POST /api/v1/auth/login — backend: AuthController.login. */
export const POST = route({
  id: 'AuthController.login',
  method: 'POST',
  path: '/api/v1/auth/login',
  public: true,
  throttle: { limit: 10, ttl: 60_000 },
  status: 200,
  guard: ({ req, body }) => localAuthenticate(req, body),
  doc: { tag: 'Authentication', summary: 'Authenticate with email and password' },
  handler: async ({ user, request, headers }) => {
    const outcome = await inject(AuthSessionService).beginLogin(user!, requestContext(request));
    if (outcome.kind === 'mfa') {
      return { mfaRequired: true, mfaMethod: outcome.method, mfaToken: outcome.challengeToken };
    }
    setRefreshCookie(headers, outcome.pair.refreshToken, outcome.pair.refreshExpiresAt);
    return { accessToken: outcome.pair.accessToken, user: projectUser(outcome.user) };
  },
});
