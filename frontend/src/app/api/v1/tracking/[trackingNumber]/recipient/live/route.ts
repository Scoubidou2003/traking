import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { PublicServicesService } from '@/server/modules/public-services/public-services.service';
import { OptionalTokenQueryDto } from '@/server/modules/public-services/dto/http.dto';

/** GET /api/v1/tracking/:trackingNumber/recipient/live — backend: RecipientSpaceController.live. */
export const GET = route<undefined, OptionalTokenQueryDto>({
  id: 'RecipientSpaceController.live',
  method: 'GET',
  path: '/api/v1/tracking/:trackingNumber/recipient/live',
  public: true,
  throttle: { limit: 30, ttl: 60_000 },
  query: OptionalTokenQueryDto,
  doc: { tag: 'Public services' },
  handler: ({ params, query, headers }) => {
    headers.set('Cache-Control', 'no-store');
    return inject(PublicServicesService).liveDelivery(
      (params.trackingNumber as string).slice(0, 40),
      query.token
    );
  },
});
