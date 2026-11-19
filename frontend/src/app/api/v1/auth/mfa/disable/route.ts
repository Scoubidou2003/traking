import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { t } from '@/server/i18n/translate';
import { MfaService } from '@/server/modules/auth/services/mfa.service';

/** POST /api/v1/auth/mfa/disable — backend: AuthController.mfaDisable. */
export const POST = route({
  id: 'AuthController.mfaDisable',
  method: 'POST',
  path: '/api/v1/auth/mfa/disable',
  access: { authenticated: true, stepUp: true },
  throttle: { limit: 10, ttl: 60_000 },
  status: 200,
  doc: { tag: 'Authentication', summary: 'Disable two-factor authentication' },
  handler: async ({ user }) => {
    await inject(MfaService).disable(user!.id, user!.rank);
    return { message: t('auth.mfa.disabled', 'Two-factor authentication disabled.') };
  },
});
