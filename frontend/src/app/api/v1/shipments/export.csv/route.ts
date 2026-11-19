import { delegateTo, methodNotFound } from '@/server/http/not-found';
import * as dynamicRoute from '../[id]/route';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { ShipmentsService } from '@/server/modules/shipments/shipments.service';
import { ListShipmentsQueryDto } from '@/server/modules/shipments/dto/shipments.dto';

/** GET /api/v1/shipments/export.csv — backend: ShipmentsController.export. */
export const GET = route<undefined, ListShipmentsQueryDto>({
  id: 'ShipmentsController.export',
  method: 'GET',
  path: '/api/v1/shipments/export.csv',
  access: { permissions: [P.SHIPMENTS_EXPORT] },
  query: ListShipmentsQueryDto,
  doc: { tag: 'Shipments' },
  handler: ({ query, user, headers }) => {
    headers.set('Content-Type', 'text/csv; charset=utf-8');
    headers.set('Content-Disposition', 'attachment; filename="shipments.csv"');
    headers.set('Cache-Control', 'no-store');
    return inject(ShipmentsService).exportCsv(query, user!);
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405), or
// the dynamic sibling route, as Express fell through to it.
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = delegateTo(dynamicRoute.PATCH, 'id', 'export.csv');
export const DELETE = methodNotFound;
