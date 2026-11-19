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
