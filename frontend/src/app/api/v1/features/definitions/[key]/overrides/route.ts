import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { FeatureFlagsService } from '@/server/modules/feature-flags/feature-flags.service';
import {
  ListOverridesQueryDto,
  SetFeatureOverrideDto,
} from '@/server/modules/feature-flags/dto/feature-flags.dto';
import { AuditAction } from '@/server/modules/audit/audit-actions';

/** GET /api/v1/features/definitions/:key/overrides — backend: FeatureFlagsController.listOverrides. */
export const GET = route<undefined, ListOverridesQueryDto>({
  id: 'FeatureFlagsController.listOverrides',
  method: 'GET',
  path: '/api/v1/features/definitions/:key/overrides',
  access: { permissions: ['features:read'] },
  query: ListOverridesQueryDto,
  doc: { tag: 'Feature flags' },
  handler: ({ params, query }) =>
    inject(FeatureFlagsService).listOverrides(params.key as string, {
      page: query.page,
      limit: query.limit,
    }),
});

/** PUT /api/v1/features/definitions/:key/overrides — backend: FeatureFlagsController.setOverride. */
export const PUT = route<SetFeatureOverrideDto>({
  id: 'FeatureFlagsController.setOverride',
  method: 'PUT',
  path: '/api/v1/features/definitions/:key/overrides',
  access: { permissions: ['features:manage'], stepUp: true },
  audit: { action: AuditAction.FEATURE_FLAG_OVERRIDE_SET, resource: 'feature-flag' },
  body: SetFeatureOverrideDto,
  doc: { tag: 'Feature flags' },
  handler: ({ params, body, user }) =>
    inject(FeatureFlagsService).setOverride(params.key as string, body, user!.id),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
