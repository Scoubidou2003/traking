import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { LocationsService } from '@/server/modules/locations/locations.service';
import { RoutingService } from '@/server/modules/locations/routing.service';
import { SimulatorRouteQueryDto } from '@/server/modules/locations/dto/simulator-route-query.dto';

/** GET /api/v1/locations/simulator/route — backend: LocationsController.simulatorRoute. */
export const GET = route<undefined, SimulatorRouteQueryDto>({
  id: 'LocationsController.simulatorRoute',
  method: 'GET',
  path: '/api/v1/locations/simulator/route',
  access: { permissions: [P.TOURS_MANAGE] },
  throttle: { limit: 30, ttl: 60_000 },
  query: SimulatorRouteQueryDto,
  doc: { tag: 'Locations' },
  handler: ({ query }) => {
    inject(LocationsService).assertSimulatorEnabled();
    return inject(RoutingService).route([
      [query.fromLat, query.fromLng],
      [query.toLat, query.toLng],
    ]);
  },
});
