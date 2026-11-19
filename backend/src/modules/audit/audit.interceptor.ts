import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable, catchError, tap, throwError } from 'rxjs';
import { Request } from 'express';
import { AuditStatus } from '@prisma/client';
import { AuditService } from './audit.service';
import { AUDIT_KEY, AUDIT_SKIP_KEY, AuditMeta } from './decorators/audit.decorator';
import {
  deriveAuditTarget,
  extractResourceId,
  isAuditableByDefault,
  resourceIdFromResponse,
} from './audit-route.util';
import { RequestUser } from '../../common/authz/types';

/**
 * Writes the audit trail for every mutating request.
 *
 * The action and resource are derived from the route by default
 * (`DELETE /users/:id` → action `DELETE`, resource `users`, resourceId `:id`),
 * so a new module is audited the moment it has routes — no decorator, no enum
 * value, no migration.
 *
 * `@Audit({ action, resource })` overrides the derivation where a route cannot
 * express the event (`LOGIN` vs `LOGIN_FAILED`), and `@NoAudit()` opts a route
 * out entirely.
 *
 * Reads are not audited unless explicitly decorated — see
 * {@link isAuditableByDefault}.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly auditService: AuditService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    // Trail off (AUDIT_ENABLED) — leave the response stream unwrapped instead
    // of piping it into a no-op log().
    if (!this.auditService.enabled) return next.handle();

    // Only HTTP carries a route to derive from.
    if (context.getType() !== 'http') return next.handle();

    const skip = this.reflector.getAllAndOverride<boolean | undefined>(AUDIT_SKIP_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skip) return next.handle();

    const meta = this.reflector.getAllAndOverride<AuditMeta | undefined>(AUDIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: RequestUser; params: Record<string, string> }>();

    // Undecorated reads are noise; an explicitly decorated one still records.
    if (!meta && !isAuditableByDefault(request.method)) return next.handle();

    const derived = deriveAuditTarget(request);
    const action = meta?.action ?? derived.action;
    const resource = meta?.resource ?? derived.resource;
    const resourceId = meta?.resourceIdParam
      ? extractResourceId(request, meta.resourceIdParam)
      : derived.resourceId;

    const actor = request.user;
    const base = {
      action,
      actorUserId: actor?.id,
      actorEmail: actor?.email,
      tenantId: actor?.tenantId ?? null,
      resource,
      resourceId,
    };

    return next.handle().pipe(
      tap((response) => {
        // A create mints its id in the handler, so the route had none to give.
        const id = base.resourceId ?? resourceIdFromResponse(response);
        void this.auditService.log(
          { ...base, resourceId: id, status: AuditStatus.SUCCESS },
          request,
        );
      }),
      catchError((err) => {
        void this.auditService.log(
          {
            ...base,
            status: AuditStatus.FAILURE,
            metadata: { error: err instanceof Error ? err.message : String(err) },
          },
          request,
        );
        return throwError(() => err);
      }),
    );
  }
}
