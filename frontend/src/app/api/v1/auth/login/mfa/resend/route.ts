import { methodNotFound } from '@/server/http/not-found';
import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { t } from '@/server/i18n/translate';
import { AuthSessionService } from '@/server/modules/auth/services/auth-session.service';
import { MfaChallengeDto } from '@/server/modules/auth/dto/mfa.dto';

/** POST /api/v1/auth/login/mfa/resend — backend: AuthController.loginMfaResend. */
export const POST = route<MfaChallengeDto>({
  id: 'AuthController.loginMfaResend',
  method: 'POST',
  path: '/api/v1/auth/login/mfa/resend',
  public: true,
  throttle: { limit: 3, ttl: 60_000 },
  status: 200,
  body: MfaChallengeDto,
  doc: { tag: 'Authentication', summary: 'Mail a new sign-in code for a pending EMAIL challenge' },
  handler: async ({ body }) => {
    await inject(AuthSessionService).resendMfaLoginCode(body.mfaToken);
    return { message: t('auth.mfa.codeSent', 'A new code has been sent to your email.') };
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
