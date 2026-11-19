import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { HealthService } from '@/server/modules/health/health.service';

/** GET /api/v1/health — backend: HealthController.check (public, never rate limited). */
export const GET = route({
  id: 'HealthController.check',
  method: 'GET',
  path: '/api/v1/health',
  public: true,
  throttle: false,
  doc: {
    tag: 'Health',
    summary: 'Full health check',
    description:
      'Every indicator, critical and optional (database, memory, storage, smtp). For diagnosis — page on /health/ready instead.',
  },
  handler: async () => {
    const { httpStatus, summary } = await inject(HealthService).check();
    return Response.json(summary, { status: httpStatus });
  },
});
