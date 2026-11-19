import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { FilesService } from '@/server/modules/storage/files/files.service';

/** GET /api/v1/files/:id/download — backend: FilesController.download. */
export const GET = route({
  id: 'FilesController.download',
  method: 'GET',
  path: '/api/v1/files/:id/download',
  access: { permissions: ['files:read:own'], ownership: { resource: 'file', param: 'id' } },
  params: { id: parseUUID },
  doc: { tag: 'Files' },
  handler: ({ params }) => inject(FilesService).getDownloadUrl(params.id as string),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
