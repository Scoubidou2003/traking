import { methodNotFound } from '@/server/http/not-found';
import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { t } from '@/server/i18n/translate';
import { RegistrationService } from '@/server/modules/auth/services/registration.service';
import { ResendVerificationDto } from '@/server/modules/auth/dto/verify-email.dto';

/** POST /api/v1/auth/resend-verification — backend: AuthController.resendVerification. */
export const POST = route<ResendVerificationDto>({
  id: 'AuthController.resendVerification',
  method: 'POST',
  path: '/api/v1/auth/resend-verification',
  public: true,
  throttle: { limit: 10, ttl: 60_000 },
  status: 200,
  body: ResendVerificationDto,
  doc: { tag: 'Authentication', summary: 'Send a new verification code' },
  handler: async ({ body }) => {
    await inject(RegistrationService).resendVerification(body.email);
    return {
      message: t(
        'auth.messages.verificationResent',
        'If the email exists and is not yet verified, a new code has been sent.'
      ),
    };
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
