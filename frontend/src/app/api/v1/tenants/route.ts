import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { TenantsService } from '@/server/modules/tenants/tenants.service';
import { CreateTenantDto, ListTenantsQueryDto } from '@/server/modules/tenants/dto/tenants.dto';

/** GET /api/v1/tenants — backend: TenantsController.list. */
export const GET = route<undefined, ListTenantsQueryDto>({
  id: 'TenantsController.list',
  method: 'GET',
  path: '/api/v1/tenants',
  access: { permissions: ['tenants:read'] },
  query: ListTenantsQueryDto,
  doc: { tag: 'Tenants' },
  handler: ({ query }) => inject(TenantsService).list({ page: query.page, limit: query.limit }),
});

/** POST /api/v1/tenants — backend: TenantsController.create. */
export const POST = route<CreateTenantDto>({
  id: 'TenantsController.create',
  method: 'POST',
  path: '/api/v1/tenants',
  access: { permissions: ['tenants:manage'], stepUp: true },
  body: CreateTenantDto,
  doc: { tag: 'Tenants' },
  handler: ({ body, user }) => inject(TenantsService).create(body, user!.id),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
