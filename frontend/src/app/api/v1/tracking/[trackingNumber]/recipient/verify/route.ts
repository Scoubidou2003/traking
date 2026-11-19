import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { PublicServicesService } from '@/server/modules/public-services/public-services.service';
import { RecipientVerifyDto } from '@/server/modules/public-services/dto/public-services.dto';

/** POST /api/v1/tracking/:trackingNumber/recipient/verify — backend: RecipientSpaceController.verify. */
export const POST = route<RecipientVerifyDto>({
  id: 'RecipientSpaceController.verify',
  method: 'POST',
  path: '/api/v1/tracking/:trackingNumber/recipient/verify',
  public: true,
  throttle: { limit: 5, ttl: 60_000 },
  status: 200,
  body: RecipientVerifyDto,
  doc: { tag: 'Public services' },
  handler: ({ params, body, headers }) => {
    headers.set('Cache-Control', 'no-store');
    return inject(PublicServicesService).verifyRecipient(
      (params.trackingNumber as string).slice(0, 40),
      body.code
    );
  },
});
