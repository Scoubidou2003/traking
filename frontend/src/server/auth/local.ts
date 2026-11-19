import type { NextRequest } from 'next/server';
import { inject } from '../core/di';
import { HttpException, UnauthorizedException } from '../http/exceptions';
import type { RequestUser } from '../common/authz/types';
import { AuthSessionService } from '../modules/auth/services/auth-session.service';

/**
 * The login route's LocalAuthGuard (passport-local with usernameField 'email'):
 * credentials from the body, else the query string; missing ones fail with
 * passport's bare 401; wrong ones with "Invalid credentials".
 */
export async function localAuthenticate(req: NextRequest, body: unknown): Promise<RequestUser> {
  const lookup = (field: string): unknown => {
    const fromBody =
      body && typeof body === 'object' ? (body as Record<string, unknown>)[field] : undefined;
    return fromBody || new URL(req.url).searchParams.get(field) || undefined;
  };
  const email = lookup('email');
  const password = lookup('password');
  if (!email || !password) {
    const e = new HttpException({ message: 'Unauthorized', statusCode: 401 }, 401);
    e.name = 'UnauthorizedException';
    throw e;
  }
  const result = await inject(AuthSessionService).validateForLogin(
    email as string,
    password as string
  );
  // Generic message — no enumeration leak.
  if (!result) throw new UnauthorizedException('Invalid credentials');
  return result;
}
