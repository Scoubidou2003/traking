import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { RecipientLocatorService } from '@/server/modules/dispatch/recipient-locator.service';
import { requireTenantId } from '@/server/common/authz/tenant-context';
import { PlaceDto } from '@/server/modules/dispatch/dto/http.dto';

/** POST /api/v1/dispatch/parcels/:id/locate — backend: DispatchController.locate. */
export const POST = route<PlaceDto>({
  id: 'DispatchController.locate',
  method: 'POST',
  path: '/api/v1/dispatch/parcels/:id/locate',
  access: { permissions: [P.TOURS_MANAGE] },
  throttle: { limit: 30, ttl: 60_000 },
  status: 200,
  params: { id: parseUUID },
  body: PlaceDto,
  doc: { tag: 'Dispatch' },
  handler: ({ params, body, user }) => {
    const at =
      body.latitude != null && body.longitude != null
        ? { latitude: body.latitude, longitude: body.longitude }
        : undefined;
    return inject(RecipientLocatorService).place(requireTenantId(user!), params.id as string, at);
  },
});
