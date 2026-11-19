import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { PublicServicesService } from '@/server/modules/public-services/public-services.service';
import { TokenQueryDto } from '@/server/modules/public-services/dto/http.dto';

/** GET /api/v1/tracking/:trackingNumber/recipient/options — backend: RecipientSpaceController.options. */
export const GET = route<undefined, TokenQueryDto>({
  id: 'RecipientSpaceController.options',
  method: 'GET',
  path: '/api/v1/tracking/:trackingNumber/recipient/options',
  public: true,
  query: TokenQueryDto,
  doc: { tag: 'Public services' },
  handler: ({ params, query, headers }) => {
    headers.set('Cache-Control', 'no-store');
    return inject(PublicServicesService).recipientOptions(
      (params.trackingNumber as string).slice(0, 40),
      query.token
    );
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
