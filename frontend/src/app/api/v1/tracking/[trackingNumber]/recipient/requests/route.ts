import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { PublicServicesService } from '@/server/modules/public-services/public-services.service';
import { DeliveryRequestDto } from '@/server/modules/public-services/dto/public-services.dto';

/** POST /api/v1/tracking/:trackingNumber/recipient/requests — backend: RecipientSpaceController.request. */
export const POST = route<DeliveryRequestDto>({
  id: 'RecipientSpaceController.request',
  method: 'POST',
  path: '/api/v1/tracking/:trackingNumber/recipient/requests',
  public: true,
  throttle: { limit: 10, ttl: 60_000 },
  body: DeliveryRequestDto,
  doc: { tag: 'Public services' },
  handler: ({ params, body }) =>
    inject(PublicServicesService).createDeliveryRequest(
      (params.trackingNumber as string).slice(0, 40),
      body
    ),
});
