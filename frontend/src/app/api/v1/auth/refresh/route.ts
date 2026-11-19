import { methodNotFound } from '@/server/http/not-found';
import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { BadRequestException } from '@/server/http/exceptions';
import { AuthSessionService } from '@/server/modules/auth/services/auth-session.service';
import { REFRESH_COOKIE, requestContext, setRefreshCookie } from '@/server/modules/auth/auth.http';

/** POST /api/v1/auth/refresh — backend: AuthController.refresh. */
export const POST = route({
  id: 'AuthController.refresh',
  method: 'POST',
  path: '/api/v1/auth/refresh',
  public: true,
  throttle: { limit: 60, ttl: 60_000 },
  status: 200,
  doc: {
    tag: 'Authentication',
    summary: 'Rotate the refresh token (cookie) and get a new access token',
  },
  handler: async ({ req, request, headers }) => {
    const raw = req.cookies.get(REFRESH_COOKIE)?.value;
    if (!raw) throw new BadRequestException('Refresh cookie missing');
    const { accessToken, refreshToken, refreshExpiresAt } = await inject(
      AuthSessionService
    ).refreshTokens(raw, requestContext(request));
    setRefreshCookie(headers, refreshToken, refreshExpiresAt);
    return { accessToken };
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
