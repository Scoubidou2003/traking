import { methodNotFound } from '@/server/http/not-found';
import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { t } from '@/server/i18n/translate';
import { PasswordService } from '@/server/modules/auth/services/password.service';
import { ChangePasswordDto } from '@/server/modules/auth/dto/change-password.dto';

/** POST /api/v1/auth/change-password — backend: AuthController.changePassword. */
export const POST = route<ChangePasswordDto>({
  id: 'AuthController.changePassword',
  method: 'POST',
  path: '/api/v1/auth/change-password',
  access: { authenticated: true },
  throttle: { limit: 10, ttl: 60_000 },
  status: 200,
  body: ChangePasswordDto,
  doc: { tag: 'Authentication', summary: 'Change the password' },
  handler: async ({ user, body }) => {
    await inject(PasswordService).changePassword(user!.id, body.currentPassword, body.newPassword);
    return {
      message: t('auth.messages.passwordChanged', 'Password updated. Please log in again.'),
    };
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
