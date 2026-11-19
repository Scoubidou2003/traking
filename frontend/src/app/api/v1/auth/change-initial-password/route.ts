import { methodNotFound } from '@/server/http/not-found';
import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { t } from '@/server/i18n/translate';
import { PasswordService } from '@/server/modules/auth/services/password.service';
import { ChangeInitialCredentialsDto } from '@/server/modules/auth/dto/change-password.dto';

/** POST /api/v1/auth/change-initial-password — backend: AuthController.changeInitialPassword. */
export const POST = route<ChangeInitialCredentialsDto>({
  id: 'AuthController.changeInitialPassword',
  method: 'POST',
  path: '/api/v1/auth/change-initial-password',
  access: { authenticated: true, allowedWhilePasswordChange: true },
  throttle: { limit: 10, ttl: 60_000 },
  status: 200,
  body: ChangeInitialCredentialsDto,
  doc: {
    tag: 'Authentication',
    summary: 'Replace the initial password (and optionally the email)',
  },
  handler: async ({ user, body }) => {
    const { emailChanged } = await inject(PasswordService).changeInitialPassword(
      user!.id,
      body.currentPassword,
      body.newPassword,
      body.newEmail
    );
    return {
      message: emailChanged
        ? t(
            'auth.messages.initialCredentialsChanged',
            'Initial password and email changed. Please log in again with your new email.'
          )
        : t(
            'auth.messages.initialPasswordChanged',
            'Initial password changed. Please log in again.'
          ),
    };
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
