import { delegateTo, methodNotFound } from '@/server/http/not-found';
import * as dynamicRoute from '../[id]/route';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { UsersService } from '@/server/modules/users/users.service';
import { t } from '@/server/i18n/translate';
import { UpdateProfileDto } from '@/server/modules/users/dto/update-profile.dto';

/** GET /api/v1/users/me — backend: UsersController.getOwn. */
export const GET = route({
  id: 'UsersController.getOwn',
  method: 'GET',
  path: '/api/v1/users/me',
  access: { authenticated: true },
  doc: { tag: 'Users' },
  handler: ({ user }) => inject(UsersService).getOwnProfile(user!.id),
});

/** PATCH /api/v1/users/me — backend: UsersController.updateOwn. */
export const PATCH = route<UpdateProfileDto>({
  id: 'UsersController.updateOwn',
  method: 'PATCH',
  path: '/api/v1/users/me',
  access: { permissions: ['profile:update:own'] },
  body: UpdateProfileDto,
  doc: { tag: 'Users' },
  handler: async ({ user, body }) => {
    await inject(UsersService).updateOwnProfile(user!.id, body);
    return { message: t('common.messages.profileUpdated', 'Profile updated.') };
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405), or
// the dynamic sibling route, as Express fell through to it.
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const DELETE = delegateTo(dynamicRoute.DELETE, 'id', 'me');
