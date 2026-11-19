import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { BusinessRequestsService } from '@/server/modules/organizations/business-requests.service';
import { ApproveBusinessRequestDto } from '@/server/modules/organizations/dto/organizations.dto';

/** POST /api/v1/platform/requests/:id/approve — backend: PlatformController.approveBusinessRequest. */
export const POST = route<ApproveBusinessRequestDto>({
  id: 'PlatformController.approveBusinessRequest',
  method: 'POST',
  path: '/api/v1/platform/requests/:id/approve',
  access: { permissions: ['tenants:manage'] },
  params: { id: parseUUID },
  body: ApproveBusinessRequestDto,
  doc: { tag: 'Platform' },
  handler: ({ params, body, user }) =>
    inject(BusinessRequestsService).approve(params.id as string, body, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
