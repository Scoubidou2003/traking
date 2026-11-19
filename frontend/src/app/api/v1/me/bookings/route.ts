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
