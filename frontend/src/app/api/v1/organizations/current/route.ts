import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import { OrganizationsService } from '@/server/modules/organizations/organizations.service';
import { UpdateCurrentOrganizationDto } from '@/server/modules/organizations/dto/organizations.dto';

/** GET /api/v1/organizations/current — backend: CurrentOrganizationController.current. */
export const GET = route({
  id: 'CurrentOrganizationController.current',
  method: 'GET',
  path: '/api/v1/organizations/current',
  access: { permissions: [P.ORG_READ] },
  doc: { tag: 'Organization' },
  handler: ({ user }) => inject(OrganizationsService).current(user!),
});

/** PATCH /api/v1/organizations/current — backend: CurrentOrganizationController.update. */
export const PATCH = route<UpdateCurrentOrganizationDto>({
  id: 'CurrentOrganizationController.update',
  method: 'PATCH',
  path: '/api/v1/organizations/current',
  access: { permissions: [P.ORG_MANAGE] },
  body: UpdateCurrentOrganizationDto,
  doc: { tag: 'Organization' },
  handler: ({ body, user }) => inject(OrganizationsService).updateCurrent(body, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const DELETE = methodNotFound;
