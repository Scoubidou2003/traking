import { methodNotFound } from '@/server/http/not-found';
import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { OtpLoginService } from '@/server/modules/auth/services/otp-login.service';
import { AuthSessionService } from '@/server/modules/auth/services/auth-session.service';
import { VerifyLoginOtpDto } from '@/server/modules/auth/dto/login-otp.dto';
import { projectUser, requestContext, setRefreshCookie } from '@/server/modules/auth/auth.http';

/** POST /api/v1/auth/login/verify-otp — backend: AuthController.verifyLoginOtp. */
export const POST = route<VerifyLoginOtpDto>({
  id: 'AuthController.verifyLoginOtp',
  method: 'POST',
  path: '/api/v1/auth/login/verify-otp',
  public: true,
  throttle: { limit: 10, ttl: 60_000 },
  status: 200,
  body: VerifyLoginOtpDto,
  doc: { tag: 'Authentication', summary: 'Sign in with a one-time code' },
  handler: async ({ body, request, headers }) => {
    const user = await inject(OtpLoginService).verifyLoginOtp(
      body.email,
      body.code,
      requestContext(request)
    );
    const outcome = await inject(AuthSessionService).beginLogin(user, requestContext(request));
    if (outcome.kind === 'mfa') {
      return { mfaRequired: true, mfaMethod: outcome.method, mfaToken: outcome.challengeToken };
    }
    setRefreshCookie(headers, outcome.pair.refreshToken, outcome.pair.refreshExpiresAt);
    return { accessToken: outcome.pair.accessToken, user: projectUser(outcome.user) };
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
