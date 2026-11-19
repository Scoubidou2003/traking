import { methodNotFound } from '@/server/http/not-found';
import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { t } from '@/server/i18n/translate';
import { PasswordService } from '@/server/modules/auth/services/password.service';
import { ResetPasswordDto } from '@/server/modules/auth/dto/reset-password.dto';

/** POST /api/v1/auth/reset-password — backend: AuthController.resetPassword. */
export const POST = route<ResetPasswordDto>({
  id: 'AuthController.resetPassword',
  method: 'POST',
  path: '/api/v1/auth/reset-password',
  public: true,
  throttle: { limit: 10, ttl: 60_000 },
  status: 200,
  body: ResetPasswordDto,
  doc: { tag: 'Authentication', summary: 'Set a new password with a reset token' },
  handler: async ({ body }) => {
    await inject(PasswordService).resetPassword(body.token, body.newPassword);
    return {
      message: t(
        'auth.messages.passwordReset',
        'Password updated. Please log in with the new password.'
      ),
    };
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
