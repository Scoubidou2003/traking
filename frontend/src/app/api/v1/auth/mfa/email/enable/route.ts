import { methodNotFound } from '@/server/http/not-found';
import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { t } from '@/server/i18n/translate';
import { MfaService } from '@/server/modules/auth/services/mfa.service';

/** POST /api/v1/auth/mfa/email/enable — backend: AuthController.mfaEnableEmail. */
export const POST = route({
  id: 'AuthController.mfaEnableEmail',
  method: 'POST',
  path: '/api/v1/auth/mfa/email/enable',
  access: { authenticated: true, stepUp: true },
  throttle: { limit: 10, ttl: 60_000 },
  status: 200,
  doc: { tag: 'Authentication', summary: 'Enable two-factor authentication by email' },
  handler: async ({ user }) => {
    await inject(MfaService).enableEmail(user!.id);
    return { message: t('auth.mfa.enabled', 'Two-factor authentication enabled.') };
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
