import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { LogsService } from '@/server/modules/logs/logs.service';
import { AuditAction } from '@/server/modules/audit/audit-actions';

/** GET /api/v1/logs/archives/download — backend: LogsController.download. */
export const GET = route({
  id: 'LogsController.download',
  method: 'GET',
  path: '/api/v1/logs/archives/download',
  access: { permissions: ['logs:read'] },
  audit: { action: AuditAction.RESOURCE_ACCESSED, resource: 'log-archive' },
  doc: { tag: 'Logs' },
  handler: async ({ query }) => {
    const url = await inject(LogsService).getDownloadUrl(query.key as string);
    return { url };
  },
});
