import { methodNotFound } from '@/server/http/not-found';
import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { HealthService } from '@/server/modules/health/health.service';

/** GET /api/v1/health/live — backend: HealthController.live (public, never rate limited). */
export const GET = route({
  id: 'HealthController.live',
  method: 'GET',
  path: '/api/v1/health/live',
  public: true,
  throttle: false,
  doc: {
    tag: 'Health',
    summary: 'Liveness probe',
    description: 'Process health only (heap, RSS). Never touches a dependency.',
  },
  handler: async () => {
    const { httpStatus, summary } = await inject(HealthService).live();
    return Response.json(summary, { status: httpStatus });
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
