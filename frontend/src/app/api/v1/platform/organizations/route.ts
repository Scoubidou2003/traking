import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { OrganizationsService } from '@/server/modules/organizations/organizations.service';
import {
  CreateOrganizationDto,
  ListOrganizationsQueryDto,
} from '@/server/modules/organizations/dto/organizations.dto';

/** GET /api/v1/platform/organizations — backend: PlatformController.list. */
export const GET = route<undefined, ListOrganizationsQueryDto>({
  id: 'PlatformController.list',
  method: 'GET',
  path: '/api/v1/platform/organizations',
  access: { permissions: ['tenants:read'] },
  query: ListOrganizationsQueryDto,
  doc: { tag: 'Platform' },
  handler: ({ query }) => inject(OrganizationsService).list(query),
});

/** POST /api/v1/platform/organizations — backend: PlatformController.create. */
export const POST = route<CreateOrganizationDto>({
  id: 'PlatformController.create',
  method: 'POST',
  path: '/api/v1/platform/organizations',
  access: { permissions: ['tenants:manage'] },
  body: CreateOrganizationDto,
  doc: { tag: 'Platform' },
  handler: ({ body, user }) => inject(OrganizationsService).create(body, user!),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
