import { AuditStatus } from '@prisma/client';
import { inject } from '../core/di';
import type { RequestUser } from '../common/authz/types';
import { AuditService } from '../modules/audit/audit.service';
import type { AuditMeta } from '../modules/audit/decorators/audit.decorator';
import {
  deriveAuditTarget,
  extractResourceId,
  isAuditableByDefault,
  resourceIdFromResponse,
} from '../modules/audit/audit-route.util';
import type { Request } from './request';

/**
 * The backend's AuditInterceptor: after the guards, around validation and the
 * handler, one SUCCESS or FAILURE row per audited request. Undecorated reads
 * are not audited; `audit: false` (backend `@NoAudit()`) skips the route.
 */
export function startAudit(
  meta: AuditMeta | false | undefined,
  request: Request,
  user: RequestUser | undefined
): { success(result: unknown): void; failure(err: unknown): void } | null {
  const auditService = inject(AuditService);
  if (!auditService.enabled) return null;
  if (meta === false) return null;
  if (!meta && !isAuditableByDefault(request.method)) return null;

  const derived = deriveAuditTarget(request);
  const base = {
    action: meta?.action ?? derived.action,
    actorUserId: user?.id,
    actorEmail: user?.email,
    tenantId: user?.tenantId ?? null,
    resource: meta?.resource ?? derived.resource,
    resourceId: meta?.resourceIdParam
      ? extractResourceId(request, meta.resourceIdParam)
      : derived.resourceId,
  };

  return {
    success(result) {
      // A create mints its id in the handler, so the route had none to give.
      const id = base.resourceId ?? resourceIdFromResponse(result);
      void auditService.log({ ...base, resourceId: id, status: AuditStatus.SUCCESS }, request);
    },
    failure(err) {
      void auditService.log(
        {
          ...base,
          status: AuditStatus.FAILURE,
          metadata: { error: err instanceof Error ? err.message : String(err) },
        },
        request
      );
    },
  };
}
