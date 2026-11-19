import { methodNotFound } from '@/server/http/not-found';
import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { t } from '@/server/i18n/translate';
import { RegistrationService } from '@/server/modules/auth/services/registration.service';
import { VerifyEmailByCodeDto } from '@/server/modules/auth/dto/verify-email.dto';

/** POST /api/v1/auth/verify-email/code — backend: AuthController.verifyByCode. */
export const POST = route<VerifyEmailByCodeDto>({
  id: 'AuthController.verifyByCode',
  method: 'POST',
  path: '/api/v1/auth/verify-email/code',
  public: true,
  throttle: { limit: 10, ttl: 60_000 },
  status: 200,
  body: VerifyEmailByCodeDto,
  doc: { tag: 'Authentication', summary: 'Verify the email address with the emailed code' },
  handler: async ({ body }) => {
    await inject(RegistrationService).verifyEmailByCode(body.email, body.code);
    return { message: t('auth.messages.emailVerified', 'Email verified. You can now log in.') };
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
