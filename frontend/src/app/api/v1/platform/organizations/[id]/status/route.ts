import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { OrganizationsService } from '@/server/modules/organizations/organizations.service';
import { SetOrganizationStatusDto } from '@/server/modules/organizations/dto/organizations.dto';

/** POST /api/v1/platform/organizations/:id/status — backend: PlatformController.setStatus. */
export const POST = route<SetOrganizationStatusDto>({
  id: 'PlatformController.setStatus',
  method: 'POST',
  path: '/api/v1/platform/organizations/:id/status',
  access: { permissions: ['tenants:manage'], stepUp: true },
  status: 200,
  params: { id: parseUUID },
  body: SetOrganizationStatusDto,
  doc: { tag: 'Platform' },
  handler: ({ params, body, user }) =>
    inject(OrganizationsService).setStatus(params.id as string, body, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
