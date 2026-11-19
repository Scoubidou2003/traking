import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { FilesService } from '@/server/modules/storage/files/files.service';

/** DELETE /api/v1/files/:id — backend: FilesController.remove. */
export const DELETE = route({
  id: 'FilesController.remove',
  method: 'DELETE',
  path: '/api/v1/files/:id',
  access: { permissions: ['files:delete:own'], ownership: { resource: 'file', param: 'id' } },
  status: 204,
  params: { id: parseUUID },
  doc: { tag: 'Files' },
  handler: async ({ params }) => {
    await inject(FilesService).remove(params.id as string);
  },
});
