import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { FeatureFlagsService } from '@/server/modules/feature-flags/feature-flags.service';
import { CreateFeatureFlagDto } from '@/server/modules/feature-flags/dto/feature-flags.dto';
import { AuditAction } from '@/server/modules/audit/audit-actions';

/** GET /api/v1/features/definitions — backend: FeatureFlagsController.listFlags. */
export const GET = route({
  id: 'FeatureFlagsController.listFlags',
  method: 'GET',
  path: '/api/v1/features/definitions',
  access: { permissions: ['features:read'] },
  doc: { tag: 'Feature flags' },
  handler: () => inject(FeatureFlagsService).listFlags(),
});

/** POST /api/v1/features/definitions — backend: FeatureFlagsController.create. */
export const POST = route<CreateFeatureFlagDto>({
  id: 'FeatureFlagsController.create',
  method: 'POST',
  path: '/api/v1/features/definitions',
  access: { permissions: ['features:manage'], stepUp: true },
  audit: { action: AuditAction.FEATURE_FLAG_CREATED, resource: 'feature-flag' },
  body: CreateFeatureFlagDto,
  doc: { tag: 'Feature flags' },
  handler: ({ body, user }) => inject(FeatureFlagsService).createFlag(body, user!.id),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
