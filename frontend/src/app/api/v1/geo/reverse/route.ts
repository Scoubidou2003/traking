import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { GeocodingService } from '@/server/modules/dispatch/geocoding.service';
import { GeoReverseQueryDto } from '@/server/modules/dispatch/dto/http.dto';

/** GET /api/v1/geo/reverse — backend: DispatchController.reverse. */
export const GET = route<undefined, GeoReverseQueryDto>({
  id: 'DispatchController.reverse',
  method: 'GET',
  path: '/api/v1/geo/reverse',
  access: { permissions: [P.SHIPMENTS_CREATE] },
  audit: false,
  throttle: { limit: 60, ttl: 60_000 },
  query: GeoReverseQueryDto,
  doc: { tag: 'Dispatch' },
  handler: ({ query, lang }) => inject(GeocodingService).reverse(query.lat, query.lng, lang),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
