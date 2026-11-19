import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { FeatureFlagsService } from '@/server/modules/feature-flags/feature-flags.service';
import { AuditAction } from '@/server/modules/audit/audit-actions';

/** DELETE /api/v1/features/definitions/:key/overrides/:userId — backend: FeatureFlagsController.removeOverride. */
export const DELETE = route({
  id: 'FeatureFlagsController.removeOverride',
  method: 'DELETE',
  path: '/api/v1/features/definitions/:key/overrides/:userId',
  access: { permissions: ['features:manage'], stepUp: true },
  audit: { action: AuditAction.FEATURE_FLAG_OVERRIDE_REMOVED, resource: 'feature-flag' },
  status: 204,
  params: { userId: parseUUID },
  doc: { tag: 'Feature flags' },
  handler: async ({ params }) => {
    await inject(FeatureFlagsService).removeOverride(params.key as string, params.userId as string);
  },
});
