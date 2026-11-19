import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { t } from '@/server/i18n/translate';
import { MfaService } from '@/server/modules/auth/services/mfa.service';
import { VerifyMfaCodeDto } from '@/server/modules/auth/dto/mfa.dto';

/** POST /api/v1/auth/mfa/verify-enroll — backend: AuthController.mfaVerifyEnroll. */
export const POST = route<VerifyMfaCodeDto>({
  id: 'AuthController.mfaVerifyEnroll',
  method: 'POST',
  path: '/api/v1/auth/mfa/verify-enroll',
  access: { authenticated: true, stepUp: true },
  throttle: { limit: 10, ttl: 60_000 },
  status: 200,
  body: VerifyMfaCodeDto,
  doc: { tag: 'Authentication', summary: 'Confirm the authenticator app with a code' },
  handler: async ({ user, body }) => {
    await inject(MfaService).confirmEnrollment(user!.id, body.code);
    return { message: t('auth.mfa.totpEnabled', 'Authenticator app enabled.') };
  },
});
