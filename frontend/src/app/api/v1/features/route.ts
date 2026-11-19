import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { FeatureFlagsService } from '@/server/modules/feature-flags/feature-flags.service';

/** GET /api/v1/features — backend: FeatureFlagsController.myFeatures. */
export const GET = route({
  id: 'FeatureFlagsController.myFeatures',
  method: 'GET',
  path: '/api/v1/features',
  access: { authenticated: true },
  doc: { tag: 'Feature flags' },
  handler: async ({ user }) => ({
    features: await inject(FeatureFlagsService).resolveForUser(user!.id),
  }),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
