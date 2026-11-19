import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseEnum, parseInt10 } from '@/server/http/pipes';
import { AuditService } from '@/server/modules/audit/audit.service';
import { tenantScope } from '@/server/common/authz/tenant-scope';
import { AuditStatus } from '@prisma/client';

/** GET /api/v1/admin/audit — backend: AuditController.list. */
export const GET = route({
  id: 'AuditController.list',
  method: 'GET',
  path: '/api/v1/admin/audit',
  access: { permissions: ['audit:read'] },
  doc: { tag: 'Audit' },
  handler: ({ query, user }) => {
    const page = parseInt10(query.page, 1);
    const limit = parseInt10(query.limit, 50);
    const status = parseEnum(AuditStatus, query.status, { optional: true });
    const str = (k: string) => query[k] as string | undefined;
    const scoped = tenantScope(user!).tenantId ?? str('tenantId');
    const from = str('from');
    const to = str('to');
    return inject(AuditService).list({
      page,
      limit: Math.min(200, Math.max(1, limit)),
      action: str('action'),
      status,
      actorUserId: str('actorUserId'),
      tenantId: scoped,
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
    });
  },
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const POST = methodNotFound;
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
