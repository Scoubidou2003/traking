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
