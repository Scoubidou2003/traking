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
