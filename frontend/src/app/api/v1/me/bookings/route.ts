import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { CustomerSpaceService } from '@/server/modules/public-services/customer-space.service';
import { CreateBookingDto } from '@/server/modules/public-services/dto/public-services.dto';

/** POST /api/v1/me/bookings — backend: CustomerSpaceController.book. */
export const POST = route<CreateBookingDto>({
  id: 'CustomerSpaceController.book',
  method: 'POST',
  path: '/api/v1/me/bookings',
  access: { permissions: [P.CUSTOMER_SELF] },
  throttle: { limit: 20, ttl: 60_000 },
  body: CreateBookingDto,
  doc: { tag: 'Customer space' },
  handler: ({ body, user }) => inject(CustomerSpaceService).book(body, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
