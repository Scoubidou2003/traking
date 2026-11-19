import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { PublicServicesService } from '@/server/modules/public-services/public-services.service';
import { QuoteQueryDto } from '@/server/modules/public-services/dto/public-services.dto';

/** GET /api/v1/public/quote — backend: PublicServicesController.quote. */
export const GET = route<undefined, QuoteQueryDto>({
  id: 'PublicServicesController.quote',
  method: 'GET',
  path: '/api/v1/public/quote',
  public: true,
  throttle: { limit: 60, ttl: 60_000 },
  query: QuoteQueryDto,
  doc: { tag: 'Public services' },
  handler: ({ query }) => inject(PublicServicesService).quote(query),
});
