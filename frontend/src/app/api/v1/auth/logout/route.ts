import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { t } from '@/server/i18n/translate';
import { AuthSessionService } from '@/server/modules/auth/services/auth-session.service';
import { REFRESH_COOKIE, clearRefreshCookie } from '@/server/modules/auth/auth.http';

/** POST /api/v1/auth/logout — backend: AuthController.logout. */
export const POST = route({
  id: 'AuthController.logout',
  method: 'POST',
  path: '/api/v1/auth/logout',
  access: { authenticated: true, allowedWhilePasswordChange: true },
  throttle: { limit: 10, ttl: 60_000 },
  status: 200,
  doc: { tag: 'Authentication', summary: 'Revoke the current session' },
  handler: async ({ req, user, headers }) => {
    await inject(AuthSessionService).logout(req.cookies.get(REFRESH_COOKIE)?.value, user!);
    clearRefreshCookie(headers);
    return { message: t('auth.messages.loggedOut', 'Logged out.') };
  },
});
