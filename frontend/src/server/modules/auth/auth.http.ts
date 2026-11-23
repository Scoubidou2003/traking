import { isBaseAdminEmail } from '@/server/common/constants/default-admins';
import type { RequestUser } from '@/server/common/authz/types';
import { clearCookie, setCookie } from '@/server/http/cookies';
import type { Request } from '@/server/http/request';
import type { AuthenticatedUserDto } from './dto/auth-response.dto';

/** HTTP helpers of the backend's AuthController, shared by the auth route handlers. */
export const REFRESH_COOKIE = 'refreshToken';

export function refreshCookieOptions(): {
  httpOnly: true;
  secure: boolean;
  sameSite: 'strict';
  path: string;
} {
  return {
    httpOnly: true,
    // Any deployed environment (staging included) runs behind HTTPS.
    secure: ['production', 'staging'].includes(
      process.env.APP_ENV ?? process.env.NODE_ENV ?? 'development'
    ),
    sameSite: 'strict',
    path: '/',
  };
}

/**
 * Readable by the page, holds nothing secret: it only tells the browser that a
 * session may exist, so a visitor who never signed in does not call
 * /auth/refresh (a failed request on every page view). Same lifetime as the
 * refresh cookie, set and cleared with it.
 */
export const SESSION_HINT_COOKIE = 'ht_session';

function sessionHintOptions() {
  const { secure, path } = refreshCookieOptions();
  return { httpOnly: false, secure, sameSite: 'lax' as const, path };
}

export function setRefreshCookie(headers: Headers, token: string, expiresAt: Date): void {
  setCookie(headers, REFRESH_COOKIE, token, { ...refreshCookieOptions(), expires: expiresAt });
  setCookie(headers, SESSION_HINT_COOKIE, '1', { ...sessionHintOptions(), expires: expiresAt });
}

export function clearRefreshCookie(headers: Headers): void {
  clearCookie(headers, REFRESH_COOKIE, refreshCookieOptions());
  clearCookie(headers, SESSION_HINT_COOKIE, sessionHintOptions());
}

export function projectUser(user: RequestUser): AuthenticatedUserDto {
  return {
    id: user.id,
    email: user.email,
    type: user.type,
    isEmailVerified: user.isEmailVerified,
    mustChangePassword: user.mustChangePassword,
    canPersonalizeEmail: user.mustChangePassword && isBaseAdminEmail(user.email),
    roles: user.roles,
    permissions: user.permissions,
  };
}

export function requestContext(request: Request): { ipAddress?: string; userAgent?: string } {
  return { ipAddress: request.ip, userAgent: request.get('user-agent') ?? undefined };
}
