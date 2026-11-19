import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { FeatureFlagsService } from '@/server/modules/feature-flags/feature-flags.service';
import { UpdateFeatureFlagDto } from '@/server/modules/feature-flags/dto/feature-flags.dto';
import { AuditAction } from '@/server/modules/audit/audit-actions';

/** PATCH /api/v1/features/definitions/:key — backend: FeatureFlagsController.update. */
export const PATCH = route<UpdateFeatureFlagDto>({
  id: 'FeatureFlagsController.update',
  method: 'PATCH',
  path: '/api/v1/features/definitions/:key',
  access: { permissions: ['features:manage'], stepUp: true },
  audit: { action: AuditAction.FEATURE_FLAG_UPDATED, resource: 'feature-flag' },
  body: UpdateFeatureFlagDto,
  doc: { tag: 'Feature flags' },
  handler: ({ params, body, user }) =>
    inject(FeatureFlagsService).updateFlag(params.key as string, body, user!.id),
});

/** DELETE /api/v1/features/definitions/:key — backend: FeatureFlagsController.remove. */
export const DELETE = route({
  id: 'FeatureFlagsController.remove',
  method: 'DELETE',
  path: '/api/v1/features/definitions/:key',
  access: { permissions: ['features:manage'], stepUp: true },
  audit: { action: AuditAction.FEATURE_FLAG_DELETED, resource: 'feature-flag' },
  status: 204,
  doc: { tag: 'Feature flags' },
  handler: async ({ params }) => {
    await inject(FeatureFlagsService).deleteFlag(params.key as string);
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const POST = methodNotFound;
export const PUT = methodNotFound;
