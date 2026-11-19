import { methodNotFound } from '@/server/http/not-found';
import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { t } from '@/server/i18n/translate';
import { setCookie } from '@/server/http/cookies';
import { AuthSessionService } from '@/server/modules/auth/services/auth-session.service';
import { StepUpDto } from '@/server/modules/auth/dto/mfa.dto';
import { STEP_UP_COOKIE } from '@/server/modules/auth/decorators/step-up.decorator';
import { refreshCookieOptions } from '@/server/modules/auth/auth.http';

/** POST /api/v1/auth/step-up — backend: AuthController.stepUp. */
export const POST = route<StepUpDto>({
  id: 'AuthController.stepUp',
  method: 'POST',
  path: '/api/v1/auth/step-up',
  access: { authenticated: true },
  throttle: { limit: 10, ttl: 60_000 },
  status: 200,
  body: StepUpDto,
  doc: { tag: 'Authentication', summary: 'Re-authenticate before a sensitive action' },
  handler: async ({ user, body, headers }) => {
    const { token, expiresAt } = await inject(AuthSessionService).issueStepUpToken(
      user!,
      body.password,
      body.code
    );
    setCookie(headers, STEP_UP_COOKIE, token, { ...refreshCookieOptions(), expires: expiresAt });
    return { message: t('auth.stepUp.granted', 'Re-authentication successful.') };
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
