import { methodNotFound } from '@/server/http/not-found';
import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { HealthService } from '@/server/modules/health/health.service';

/** GET /api/v1/health/ready — backend: HealthController.ready (public, never rate limited). */
export const GET = route({
  id: 'HealthController.ready',
  method: 'GET',
  path: '/api/v1/health/ready',
  public: true,
  throttle: false,
  doc: {
    tag: 'Health',
    summary: 'Readiness probe',
    description: 'Critical dependencies only (PostgreSQL). This is the route to page on.',
  },
  handler: async () => {
    const { httpStatus, summary } = await inject(HealthService).ready();
    return Response.json(summary, { status: httpStatus });
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
