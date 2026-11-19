import { delegateTo, methodNotFound } from '@/server/http/not-found';
import * as dynamicRoute from '../[id]/route';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { FilesService } from '@/server/modules/storage/files/files.service';

/** GET /api/v1/files/me — backend: FilesController.listOwn. */
export const GET = route({
  id: 'FilesController.listOwn',
  method: 'GET',
  path: '/api/v1/files/me',
  access: { permissions: ['files:read:own'] },
  doc: { tag: 'Files' },
  handler: ({ user }) => inject(FilesService).listOwn(user!.id),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405), or
// the dynamic sibling route, as Express fell through to it.
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = delegateTo(dynamicRoute.DELETE, 'id', 'me');
