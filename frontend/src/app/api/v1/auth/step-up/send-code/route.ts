import { methodNotFound } from '@/server/http/not-found';
import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { t } from '@/server/i18n/translate';
import { AuthSessionService } from '@/server/modules/auth/services/auth-session.service';

/** POST /api/v1/auth/step-up/send-code — backend: AuthController.stepUpSendCode. */
export const POST = route({
  id: 'AuthController.stepUpSendCode',
  method: 'POST',
  path: '/api/v1/auth/step-up/send-code',
  access: { authenticated: true },
  throttle: { limit: 3, ttl: 60_000 },
  status: 200,
  doc: { tag: 'Authentication', summary: 'Email a code for re-authentication' },
  handler: async ({ user }) => {
    await inject(AuthSessionService).sendStepUpCode(user!.id);
    return { message: t('auth.mfa.codeSent', 'A new code has been sent to your email.') };
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
