import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { GeocodingService } from '@/server/modules/dispatch/geocoding.service';
import { GeoSearchQueryDto } from '@/server/modules/dispatch/dto/http.dto';

/** GET /api/v1/geo/search — backend: DispatchController.search. */
export const GET = route<undefined, GeoSearchQueryDto>({
  id: 'DispatchController.search',
  method: 'GET',
  path: '/api/v1/geo/search',
  access: { permissions: [P.SHIPMENTS_CREATE] },
  audit: false,
  throttle: { limit: 60, ttl: 60_000 },
  query: GeoSearchQueryDto,
  doc: { tag: 'Dispatch' },
  handler: ({ query, lang }) => {
    const near =
      query.lat != null && query.lng != null ? { lat: query.lat, lng: query.lng } : undefined;
    return inject(GeocodingService).search(query.q, lang, near);
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
