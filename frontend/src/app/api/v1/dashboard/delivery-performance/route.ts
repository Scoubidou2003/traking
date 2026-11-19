import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { DashboardQueryDto, DashboardService } from '@/server/modules/dashboard/dashboard.service';

/** GET /api/v1/dashboard/delivery-performance — backend: DashboardController.performance. */
export const GET = route<undefined, DashboardQueryDto>({
  id: 'DashboardController.performance',
  method: 'GET',
  path: '/api/v1/dashboard/delivery-performance',
  access: { permissions: [P.DASHBOARD_READ] },
  query: DashboardQueryDto,
  doc: { tag: 'Dashboard' },
  handler: ({ query, user }) => inject(DashboardService).performance(user!, query.days),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
