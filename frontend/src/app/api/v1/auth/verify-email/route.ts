import { methodNotFound } from '@/server/http/not-found';
import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { t } from '@/server/i18n/translate';
import { BadRequestException } from '@/server/http/exceptions';
import { RegistrationService } from '@/server/modules/auth/services/registration.service';

/** GET /api/v1/auth/verify-email — backend: AuthController.verifyByLinkGet. */
export const GET = route({
  id: 'AuthController.verifyByLinkGet',
  method: 'GET',
  path: '/api/v1/auth/verify-email',
  public: true,
  throttle: { limit: 10, ttl: 60_000 },
  doc: {
    tag: 'Authentication',
    summary: 'Verify the email address from the emailed link (token in the query)',
  },
  handler: async ({ query }) => {
    const token = query.token as string | undefined;
    if (!token) throw new BadRequestException('token query parameter is required');
    await inject(RegistrationService).verifyEmailByLink(token);
    return { message: t('auth.messages.emailVerified', 'Email verified. You can now log in.') };
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
