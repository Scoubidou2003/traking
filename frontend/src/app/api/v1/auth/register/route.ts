import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { t } from '@/server/i18n/translate';
import { RegistrationService } from '@/server/modules/auth/services/registration.service';
import { RegisterDto } from '@/server/modules/auth/dto/register.dto';
import { requestContext } from '@/server/modules/auth/auth.http';

/** POST /api/v1/auth/register — backend: AuthController.register. */
export const POST = route<RegisterDto>({
  id: 'AuthController.register',
  method: 'POST',
  path: '/api/v1/auth/register',
  public: true,
  throttle: { limit: 10, ttl: 60_000 },
  body: RegisterDto,
  doc: { tag: 'Authentication', summary: 'Register a new end-user account' },
  handler: async ({ body, request }) => {
    await inject(RegistrationService).register(body, requestContext(request));
    return {
      message: t(
        'auth.messages.registered',
        'User created. Check your inbox to verify your email.'
      ),
    };
  },
});
