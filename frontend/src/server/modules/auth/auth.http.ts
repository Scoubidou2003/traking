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

export function setRefreshCookie(headers: Headers, token: string, expiresAt: Date): void {
  setCookie(headers, REFRESH_COOKIE, token, { ...refreshCookieOptions(), expires: expiresAt });
}

export function clearRefreshCookie(headers: Headers): void {
  clearCookie(headers, REFRESH_COOKIE, refreshCookieOptions());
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
