import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { PublicServicesService } from '@/server/modules/public-services/public-services.service';
import { CarrierPointsQueryDto } from '@/server/modules/public-services/dto/http.dto';

/** GET /api/v1/public/points — backend: PublicServicesController.points. */
export const GET = route<undefined, CarrierPointsQueryDto>({
  id: 'PublicServicesController.points',
  method: 'GET',
  path: '/api/v1/public/points',
  public: true,
  query: CarrierPointsQueryDto,
  doc: { tag: 'Public services' },
  handler: ({ query }) => inject(PublicServicesService).points(query, query.carrierId),
});
