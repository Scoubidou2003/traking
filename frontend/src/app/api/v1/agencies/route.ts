import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import {
  AgenciesService,
  CreateAgencyDto,
  ListAgenciesQueryDto,
} from '@/server/modules/agencies/agencies.service';

/** GET /api/v1/agencies — backend: AgenciesController.list. */
export const GET = route<undefined, ListAgenciesQueryDto>({
  id: 'AgenciesController.list',
  method: 'GET',
  path: '/api/v1/agencies',
  access: { permissions: [P.AGENCIES_READ] },
  query: ListAgenciesQueryDto,
  doc: { tag: 'Agencies' },
  handler: ({ query, user }) => inject(AgenciesService).list(user!, query.includeInactive),
});

/** POST /api/v1/agencies — backend: AgenciesController.create. */
export const POST = route<CreateAgencyDto>({
  id: 'AgenciesController.create',
  method: 'POST',
  path: '/api/v1/agencies',
  access: { permissions: [P.AGENCIES_MANAGE] },
  body: CreateAgencyDto,
  doc: { tag: 'Agencies' },
  handler: ({ body, user }) => inject(AgenciesService).create(body, user!),
});
