import { methodNotFound } from '@/server/http/not-found';
import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { MfaService } from '@/server/modules/auth/services/mfa.service';

/** POST /api/v1/auth/mfa/enroll — backend: AuthController.mfaEnroll. */
export const POST = route({
  id: 'AuthController.mfaEnroll',
  method: 'POST',
  path: '/api/v1/auth/mfa/enroll',
  access: { authenticated: true, stepUp: true },
  throttle: { limit: 10, ttl: 60_000 },
  status: 200,
  doc: { tag: 'Authentication', summary: 'Start enrolling an authenticator app' },
  handler: ({ user }) => inject(MfaService).beginEnrollment(user!.id),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
