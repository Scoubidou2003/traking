import { methodNotFound } from '@/server/http/not-found';
import { inject } from '@/server/core/di';
import { route } from '@/server/http/route';
import { NotFoundException } from '@/server/http/exceptions';
import { STORAGE_PROVIDER, type StorageProvider } from '@/server/modules/storage/storage.types';
import { LocalStorageProvider } from '@/server/modules/storage/providers/local-storage.provider';

const CONTENT_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  pdf: 'application/pdf',
};

/** GET /api/v1/storage/local/:token — backend: LocalFilesController.download. */
export const GET = route({
  id: 'LocalFilesController.download',
  method: 'GET',
  path: '/api/v1/storage/local/:token',
  public: true,
  doc: { tag: 'Files' },
  handler: async ({ params }) => {
    const storage = inject<StorageProvider>(STORAGE_PROVIDER);
    if (!(storage instanceof LocalStorageProvider)) throw new NotFoundException();
    const key = storage.verifyToken(params.token as string);
    if (!key) throw new NotFoundException();
    let body: Buffer;
    try {
      body = await storage.read(key);
    } catch {
      throw new NotFoundException();
    }
    const ext = key.split('.').pop()?.toLowerCase() ?? '';
    return new Response(new Uint8Array(body), {
      status: 200,
      headers: {
        'Content-Type': CONTENT_TYPES[ext] ?? 'application/octet-stream',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': 'inline',
        'Cross-Origin-Resource-Policy': 'cross-origin',
      },
    });
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
