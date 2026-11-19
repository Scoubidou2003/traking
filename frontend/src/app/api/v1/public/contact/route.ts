import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { PublicServicesService } from '@/server/modules/public-services/public-services.service';
import { ContactDto } from '@/server/modules/public-services/dto/public-services.dto';

/** POST /api/v1/public/contact — backend: PublicServicesController.contact. */
export const POST = route<ContactDto>({
  id: 'PublicServicesController.contact',
  method: 'POST',
  path: '/api/v1/public/contact',
  public: true,
  throttle: { limit: 5, ttl: 60_000 },
  body: ContactDto,
  doc: { tag: 'Public services' },
  handler: ({ body }) => inject(PublicServicesService).contact(body),
});
