import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { AuthSessionService } from '@/server/modules/auth/services/auth-session.service';
import { MfaLoginDto } from '@/server/modules/auth/dto/mfa.dto';
import { projectUser, requestContext, setRefreshCookie } from '@/server/modules/auth/auth.http';

/** POST /api/v1/auth/login/mfa — backend: AuthController.loginMfa. */
export const POST = route<MfaLoginDto>({
  id: 'AuthController.loginMfa',
  method: 'POST',
  path: '/api/v1/auth/login/mfa',
  public: true,
  throttle: { limit: 10, ttl: 60_000 },
  status: 200,
  body: MfaLoginDto,
  doc: {
    tag: 'Authentication',
    summary: 'Complete login by verifying the 2FA code (emailed or TOTP)',
  },
  handler: async ({ body, request, headers }) => {
    const { pair, user } = await inject(AuthSessionService).completeMfaLogin(
      body.mfaToken,
      body.code,
      requestContext(request)
    );
    setRefreshCookie(headers, pair.refreshToken, pair.refreshExpiresAt);
    return { accessToken: pair.accessToken, user: projectUser(user) };
  },
});
