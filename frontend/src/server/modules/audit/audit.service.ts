import { Injectable, OnModuleDestroy, OnModuleInit } from '@/server/core/nest';
import { Observable, Subject } from 'rxjs';
import { ConfigService } from '@/server/config';
import { AuditStatus, AuditLog, Prisma } from '@prisma/client';
import type { AuditActionName } from '@/server/modules/audit/audit-actions';
import { Request } from '@/server/http/request';
import { PrismaService } from '@/server/db/prisma';
import { ResourceNameRegistry } from '@/server/modules/audit/resource-name.registry';
import { LoggerService } from '@/server/logging/logger';
import { clampPagination } from '@/server/common/utils/pagination.util';

export interface AuditEntry {
  /** Free-form; derived from the route or an explicit name. */
  action: AuditActionName;
  actorUserId?: string;
  actorEmail?: string;
  /** Actor display name. Left `undefined` → resolved from the actor's profile. */
  actorName?: string | null;
  /**
   * Tenant the action belongs to. When left `undefined` it is derived from the
   * actor's tenant; pass `null` explicitly for a platform-level (SYSTEM) action.
   */
  tenantId?: string | null;
  /** Tenant name. Left `undefined` → resolved from the effective `tenantId`. */
  tenantName?: string | null;
  resource?: string;
  resourceId?: string;
  /** Resource label. Left `undefined` → resolved from `resource` + `resourceId`. */
  resourceName?: string | null;
  status?: AuditStatus;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string;
  userAgent?: string;
}

/** Names/ids resolved for one audit row; never fails (best-effort snapshots). */
interface ResolvedNames {
  tenantId: string | null;
  actorName: string | null;
  tenantName: string | null;
  resourceName: string | null;
}

interface ListOptions {
  page: number;
  limit: number;
  action?: string;
  actorUserId?: string;
  tenantId?: string;
  status?: AuditStatus;
  from?: Date;
  to?: Date;
}

@Injectable()
export class AuditService implements OnModuleInit, OnModuleDestroy {
  /**
   * Whether audit **writes** are active (`audit.enabled` ← `AUDIT_ENABLED`,
   * default: production only). Read by {@link log} and by `AuditInterceptor`,
   * which skips wrapping the response stream entirely when it is false.
   * Reads (`list`) are never gated.
   */
  readonly enabled: boolean;

  /**
   * Live feed of rows as they are persisted.
   *
   * Every write path (the @Audit interceptor, the AUDIT_RECORD listener and
   * direct log() calls) funnels through {@link log}, so tapping it here is the
   * one place that sees them all. It emits only AFTER a successful insert, so
   * a subscriber never sees an entry that failed to persist.
   */
  private readonly entries$ = new Subject<AuditLog>();

  /** Writes started but not yet settled; drained by {@link flush}. */
  private readonly pending = new Set<Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: LoggerService,
    private readonly resourceNames: ResourceNameRegistry,
    configService: ConfigService
  ) {
    this.enabled = configService.get<boolean>('audit.enabled') ?? false;
  }

  /** Make the trail's state obvious at startup rather than at incident time. */
  onModuleInit(): void {
    this.logger.log(
      this.enabled
        ? 'Audit trail ENABLED — audited actions are persisted to audit_logs'
        : 'Audit trail DISABLED (AUDIT_ENABLED) — audited actions are dropped',
      'AuditService'
    );
  }

  /**
   * Persist one audit row. Failure is logged but never thrown — losing
   * the audit row must not break the underlying request. A no-op when the
   * trail is disabled, so callers never need to check.
   */
  log(entry: AuditEntry, request?: Request): Promise<void> {
    if (!this.enabled) return Promise.resolve();

    // Tracked so {@link flush} can await it. Callers fire-and-forget this, so
    // without the registry a write can outlive the request that produced it —
    // which is how an audit INSERT ends up racing a test's TRUNCATE, or a
    // shutdown drops an entry that was already acknowledged to the client.
    const work = this.persist(entry, request);
    this.pending.add(work);
    void work.finally(() => this.pending.delete(work));
    return work;
  }

  private async persist(entry: AuditEntry, request?: Request): Promise<void> {
    const resolved = await this.resolveNames(entry);
    try {
      const created = await this.prisma.auditLog.create({
        data: {
          action: entry.action,
          actorUserId: entry.actorUserId ?? null,
          actorEmail: entry.actorEmail ?? null,
          actorName: resolved.actorName,
          tenantId: resolved.tenantId,
          tenantName: resolved.tenantName,
          resource: entry.resource ?? null,
          resourceId: entry.resourceId ?? null,
          resourceName: resolved.resourceName,
          status: entry.status ?? AuditStatus.SUCCESS,
          metadata: entry.metadata ?? Prisma.JsonNull,
          ipAddress: entry.ipAddress ?? request?.ip ?? null,
          userAgent: entry.userAgent ?? request?.get('user-agent') ?? null,
        },
      });
      this.entries$.next(created);
    } catch (e) {
      this.logger.error(
        `Failed to persist audit entry for action ${entry.action}`,
        e instanceof Error ? e.stack : undefined,
        'AuditService'
      );
    }
  }

  /**
   * Resolve the human-readable snapshots (actor/tenant/resource names) and the
   * effective tenant for an entry. Each caller-supplied value wins; anything
   * left `undefined` is looked up. Never throws — resolution must not block the
   * audit write, so any failure degrades to whatever the caller passed.
   */
  private async resolveNames(entry: AuditEntry): Promise<ResolvedNames> {
    try {
      // Only hit the DB for the actor when we actually need something from it:
      // the display name or the tenant derivation.
      const needActor =
        !!entry.actorUserId && (entry.actorName === undefined || entry.tenantId === undefined);
      const actor = needActor ? await this.resolveActor(entry.actorUserId as string) : null;

      // Effective tenant: explicit value (incl. null) wins, else the actor's.
      const tenantId = entry.tenantId === undefined ? (actor?.tenantId ?? null) : entry.tenantId;

      const [tenantName, resourceName] = await Promise.all([
        entry.tenantName !== undefined
          ? Promise.resolve(entry.tenantName)
          : this.resolveTenantName(tenantId, actor),
        entry.resourceName !== undefined
          ? Promise.resolve(entry.resourceName)
          : this.resolveResourceName(entry.resource, entry.resourceId),
      ]);

      return {
        tenantId,
        actorName: entry.actorName !== undefined ? entry.actorName : (actor?.name ?? null),
        tenantName: tenantName ?? null,
        resourceName: resourceName ?? null,
      };
    } catch (e) {
      this.logger.error(
        `Failed to resolve audit names for action ${entry.action}`,
        e instanceof Error ? e.stack : undefined,
        'AuditService'
      );
      return {
        tenantId: entry.tenantId ?? null,
        actorName: entry.actorName ?? null,
        tenantName: entry.tenantName ?? null,
        resourceName: entry.resourceName ?? null,
      };
    }
  }

  /** Actor's tenant, display name (from profile) and tenant name, in one query. */
  private async resolveActor(
    actorUserId: string
  ): Promise<{ tenantId: string | null; name: string | null; tenantName: string | null } | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: actorUserId },
      select: {
        tenantId: true,
        profile: { select: { firstName: true, lastName: true } },
        tenant: { select: { name: true } },
      },
    });
    if (!user) return null;
    const name = [user.profile?.firstName, user.profile?.lastName].filter(Boolean).join(' ').trim();
    return { tenantId: user.tenantId, name: name || null, tenantName: user.tenant?.name ?? null };
  }

  /** Tenant name for `tenantId`, reusing the actor's tenant when they match. */
  private async resolveTenantName(
    tenantId: string | null,
    actor: { tenantId: string | null; tenantName: string | null } | null
  ): Promise<string | null> {
    if (!tenantId) return null;
    if (actor && actor.tenantId === tenantId) return actor.tenantName;
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { name: true },
    });
    return tenant?.name ?? null;
  }

  /**
   * Resolve a human label for the audited resource.
   *
   * Delegates to {@link ResourceNameRegistry} so a new module can teach the
   * trail to label its own entities without this file changing.
   */
  private resolveResourceName(resource?: string, resourceId?: string): Promise<string | null> {
    return this.resourceNames.resolve(resource, resourceId);
  }

  /**
   * Waits for every in-flight audit write to settle.
   *
   * Audit writes are deliberately fire-and-forget so the request path never
   * blocks on them, which means they can still be running after the response
   * is sent. Call this wherever that matters:
   *   - on shutdown, so an acknowledged action is not lost;
   *   - in tests, before truncating — a pending INSERT holds a row lock that
   *     deadlocks against TRUNCATE's ACCESS EXCLUSIVE lock.
   *
   * Loops because a settling write can enqueue nothing new, but writes started
   * while we awaited must also be drained. Never rejects: individual failures
   * are already swallowed by {@link persist}.
   */
  async flush(): Promise<void> {
    while (this.pending.size > 0) {
      await Promise.allSettled([...this.pending]);
    }
  }

  /** Drain before the connection closes, so shutdown loses no entries. */
  async onModuleDestroy(): Promise<void> {
    await this.flush();
  }

  /**
   * Rows as they are written, for the SSE endpoint.
   *
   * Hot and unbuffered: a subscriber receives only what is written while it is
   * connected, and a slow consumer cannot grow an unbounded backlog. Use
   * {@link list} for history — the stream is deliberately not a replay.
   *
   * Silent while the trail is disabled, since {@link log} returns early then.
   */
  get entries(): Observable<AuditLog> {
    return this.entries$.asObservable();
  }

  async list(opts: ListOptions) {
    const where: Prisma.AuditLogWhereInput = {
      ...(opts.action && { action: opts.action }),
      ...(opts.actorUserId && { actorUserId: opts.actorUserId }),
      ...(opts.tenantId && { tenantId: opts.tenantId }),
      ...(opts.status && { status: opts.status }),
      ...((opts.from || opts.to) && {
        createdAt: {
          ...(opts.from && { gte: opts.from }),
          ...(opts.to && { lte: opts.to }),
        },
      }),
    };

    const { page, limit, skip } = clampPagination(opts.page, opts.limit);
    const [data, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return { data, total, page, limit };
  }
}
