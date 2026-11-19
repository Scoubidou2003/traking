import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { FilesService } from '@/server/modules/storage/files/files.service';
import { BadRequestException } from '@/server/http/exceptions';

/** POST /api/v1/files — backend: FilesController.upload. */
export const POST = route({
  id: 'FilesController.upload',
  method: 'POST',
  path: '/api/v1/files',
  access: { permissions: ['files:upload'] },
  multipart: { fields: [{ name: 'file', maxCount: 1 }], limits: { fileSize: 10 * 1024 * 1024 } },
  doc: { tag: 'Files' },
  handler: ({ user, files }) => {
    const file = files.file?.[0];
    if (!file) throw new BadRequestException('file field is required');
    return inject(FilesService).upload({
      ownerAccountId: user!.id,
      buffer: file.buffer,
      originalName: file.originalname,
      mimeType: file.mimetype,
    });
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const GET = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
