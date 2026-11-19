import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { AgenciesService, UpdateAgencyDto } from '@/server/modules/agencies/agencies.service';

/** GET /api/v1/agencies/:id — backend: AgenciesController.findOne. */
export const GET = route({
  id: 'AgenciesController.findOne',
  method: 'GET',
  path: '/api/v1/agencies/:id',
  access: { permissions: [P.AGENCIES_READ] },
  params: { id: parseUUID },
  doc: { tag: 'Agencies' },
  handler: ({ params, user }) => inject(AgenciesService).findOne(params.id as string, user!),
});

/** PATCH /api/v1/agencies/:id — backend: AgenciesController.update. */
export const PATCH = route<UpdateAgencyDto>({
  id: 'AgenciesController.update',
  method: 'PATCH',
  path: '/api/v1/agencies/:id',
  access: { permissions: [P.AGENCIES_MANAGE] },
  params: { id: parseUUID },
  body: UpdateAgencyDto,
  doc: { tag: 'Agencies' },
  handler: ({ params, body, user }) =>
    inject(AgenciesService).update(params.id as string, body, user!),
});
