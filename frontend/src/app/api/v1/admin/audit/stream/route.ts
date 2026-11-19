import { route } from '@/server/http/route';
import { tenantScope } from '@/server/common/authz/tenant-scope';
import { auditStream, SSE_HEADERS } from '@/server/modules/audit/audit-stream';

/** GET /api/v1/admin/audit/stream — backend: AuditController.stream. */
export const GET = route({
  id: 'AuditController.stream',
  method: 'GET',
  path: '/api/v1/admin/audit/stream',
  access: { permissions: ['audit:read'] },
  throttle: false,
  doc: { tag: 'Audit' },
  handler: ({ req, user }) =>
    new Response(auditStream(tenantScope(user!).tenantId, req.signal), {
      status: 200,
      headers: SSE_HEADERS,
    }),
});

/** Long-lived SSE connection (closed before this limit; the client reconnects). */
export const maxDuration = 300;
