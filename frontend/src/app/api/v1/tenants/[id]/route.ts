import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { TenantsService } from '@/server/modules/tenants/tenants.service';
import { UpdateTenantDto } from '@/server/modules/tenants/dto/tenants.dto';

/** GET /api/v1/tenants/:id — backend: TenantsController.findOne. */
export const GET = route({
  id: 'TenantsController.findOne',
  method: 'GET',
  path: '/api/v1/tenants/:id',
  access: { permissions: ['tenants:read'] },
  params: { id: parseUUID },
  doc: { tag: 'Tenants' },
  handler: ({ params }) => inject(TenantsService).findOne(params.id as string),
});

/** PATCH /api/v1/tenants/:id — backend: TenantsController.update. */
export const PATCH = route<UpdateTenantDto>({
  id: 'TenantsController.update',
  method: 'PATCH',
  path: '/api/v1/tenants/:id',
  access: { permissions: ['tenants:manage'], stepUp: true },
  params: { id: parseUUID },
  body: UpdateTenantDto,
  doc: { tag: 'Tenants' },
  handler: ({ params, body }) => inject(TenantsService).update(params.id as string, body),
});

/** DELETE /api/v1/tenants/:id — backend: TenantsController.remove. */
export const DELETE = route({
  id: 'TenantsController.remove',
  method: 'DELETE',
  path: '/api/v1/tenants/:id',
  access: { permissions: ['tenants:manage'], stepUp: true },
  status: 204,
  params: { id: parseUUID },
  doc: { tag: 'Tenants' },
  handler: async ({ params }) => {
    await inject(TenantsService).remove(params.id as string);
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
