import { methodNotFound } from '@/server/http/not-found';
import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { t } from '@/server/i18n/translate';
import { PasswordService } from '@/server/modules/auth/services/password.service';
import { RequestPasswordResetDto } from '@/server/modules/auth/dto/request-password-reset.dto';

/** POST /api/v1/auth/request-password-reset — backend: AuthController.requestPasswordReset. */
export const POST = route<RequestPasswordResetDto>({
  id: 'AuthController.requestPasswordReset',
  method: 'POST',
  path: '/api/v1/auth/request-password-reset',
  public: true,
  throttle: { limit: 10, ttl: 60_000 },
  status: 200,
  body: RequestPasswordResetDto,
  doc: { tag: 'Authentication', summary: 'Email a password reset link' },
  handler: async ({ body }) => {
    await inject(PasswordService).requestPasswordReset(body.email);
    return {
      message: t(
        'auth.messages.passwordResetRequested',
        'If the email exists, a reset link has been sent.'
      ),
    };
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
