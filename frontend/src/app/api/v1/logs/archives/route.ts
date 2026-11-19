import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseEnum } from '@/server/http/pipes';
import { LogsService } from '@/server/modules/logs/logs.service';
import { LogArchiveTypeParam } from '@/server/modules/logs/dto/archive-type';

/** GET /api/v1/logs/archives — backend: LogsController.listArchives. */
export const GET = route({
  id: 'LogsController.listArchives',
  method: 'GET',
  path: '/api/v1/logs/archives',
  access: { permissions: ['logs:read'] },
  doc: { tag: 'Logs' },
  handler: ({ query }) => {
    const type =
      query.type === undefined
        ? LogArchiveTypeParam.application
        : parseEnum(LogArchiveTypeParam, query.type)!;
    return inject(LogsService).listArchives(type);
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
