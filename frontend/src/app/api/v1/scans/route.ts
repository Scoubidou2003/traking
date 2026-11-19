import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { ScanDto, ScansService } from '@/server/modules/scans/scans.service';

/** POST /api/v1/scans — backend: ScansController.scan. */
export const POST = route<ScanDto>({
  id: 'ScansController.scan',
  method: 'POST',
  path: '/api/v1/scans',
  access: { permissions: [P.SCANS_CREATE] },
  throttle: { limit: 120, ttl: 60_000 },
  status: 200,
  body: ScanDto,
  doc: { tag: 'Scans' },
  handler: ({ body, user }) => inject(ScansService).scan(body, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
