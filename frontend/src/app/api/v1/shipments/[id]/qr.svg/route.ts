import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { ShipmentsService } from '@/server/modules/shipments/shipments.service';

/** GET /api/v1/shipments/:id/qr.svg — backend: ShipmentsController.qr. */
export const GET = route({
  id: 'ShipmentsController.qr',
  method: 'GET',
  path: '/api/v1/shipments/:id/qr.svg',
  access: { permissions: [P.SHIPMENTS_READ] },
  params: { id: parseUUID },
  doc: { tag: 'Shipments' },
  handler: ({ params, user, headers }) => {
    headers.set('Content-Type', 'image/svg+xml');
    headers.set('Cache-Control', 'private, max-age=3600');
    return inject(ShipmentsService).qrSvg(params.id as string, user!);
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
