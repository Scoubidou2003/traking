import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { TrackingService } from '@/server/modules/tracking/tracking.service';

/** GET /api/v1/tracking/:trackingNumber — backend: TrackingController.lookup. */
export const GET = route({
  id: 'TrackingController.lookup',
  method: 'GET',
  path: '/api/v1/tracking/:trackingNumber',
  public: true,
  throttle: { limit: 30, ttl: 60_000 },
  doc: { tag: 'Public tracking' },
  handler: ({ params, headers }) => {
    headers.set('Cache-Control', 'no-store');
    headers.set('X-Robots-Tag', 'noindex, nofollow');
    return inject(TrackingService).lookup((params.trackingNumber as string).slice(0, 40));
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
