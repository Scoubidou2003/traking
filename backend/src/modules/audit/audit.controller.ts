import {
  Controller,
  DefaultValuePipe,
  Get,
  MessageEvent,
  ParseEnumPipe,
  ParseIntPipe,
  Query,
  Sse,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Observable, filter, map, merge, interval } from 'rxjs';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AuditStatus } from '@prisma/client';
import { AuditService } from './audit.service';
import { AuditLogPageDto } from './dto/audit-log.dto';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequestUser } from '../../common/authz/types';
import { tenantScope } from '../../common/authz/tenant-scope';
import { AuditAction } from './audit-actions';
import { ApiAuthErrors } from '../../common/decorators/api-responses.decorator';

/** Keep-alive cadence for the SSE stream; below the usual 60s proxy idle timeout. */
const HEARTBEAT_MS = 25_000;

@ApiTags('Admin · Audit log')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller('admin/audit')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @RequirePermissions('audit:read')
  @Get()
  @ApiOperation({ summary: 'List audit log entries with optional filters' })
  @ApiQuery({ name: 'page', required: false, type: Number, description: 'Default 1' })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Page size. Default 50, capped at 200.',
  })
  @ApiQuery({
    name: 'action',
    required: false,
    description: 'Exact action name. Known names are listed in KNOWN_AUDIT_ACTIONS.',
    schema: { type: 'string', example: AuditAction.DELETE },
  })
  @ApiQuery({ name: 'status', required: false, enum: AuditStatus })
  @ApiQuery({ name: 'actorUserId', required: false, type: String })
  @ApiQuery({
    name: 'tenantId',
    required: false,
    type: String,
    description:
      'Filter by tenant. Honoured only for SYSTEM operators; tenant members ' +
      'are always scoped to their own tenant regardless of this value.',
  })
  @ApiQuery({ name: 'from', required: false, type: String, description: 'ISO 8601 datetime' })
  @ApiQuery({ name: 'to', required: false, type: String, description: 'ISO 8601 datetime' })
  @ApiOkResponse({
    type: AuditLogPageDto,
    description: 'Paginated audit log entries, newest first.',
  })
  list(
    @CurrentUser() user: RequestUser,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
    // Free-form: a module may record an action this build has never seen, so
    // the value is not constrained to the known catalogue.
    @Query('action') action?: string,
    @Query('status', new ParseEnumPipe(AuditStatus, { optional: true })) status?: AuditStatus,
    @Query('actorUserId') actorUserId?: string,
    @Query('tenantId') tenantId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    // Tenant members can only read their own tenant's audit trail; a SYSTEM
    // operator (empty scope) may filter by any tenant via the query param.
    const scoped = tenantScope(user).tenantId ?? tenantId;

    return this.auditService.list({
      page,
      limit: Math.min(200, Math.max(1, limit)),
      action,
      status,
      actorUserId,
      tenantId: scoped,
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
    });
  }

  /**
   * Live audit trail over Server-Sent Events.
   *
   * Complements `GET /admin/audit` rather than replacing it: this emits only
   * what is written while the client is connected, so a UI loads history from
   * the paginated endpoint and then appends from here.
   *
   * - Tenant-scoped identically to the list endpoint — a MEMBER never receives
   *   another tenant's rows, and the filter is applied server-side so it cannot
   *   be bypassed by a crafted client.
   * - `@SkipThrottle()` because this is one long-lived connection, not traffic;
   *   letting the rate limiter see it would kill the stream.
   * - A periodic `heartbeat` keeps proxies and load balancers from reaping an
   *   idle connection. Audit traffic is bursty and can be silent for minutes.
   *
   * Silent while `AUDIT_ENABLED` is off (the default outside production) — the
   * connection still opens and heartbeats, it just carries no entries.
   */
  @RequirePermissions('audit:read')
  @SkipThrottle()
  @Sse('stream')
  @ApiOperation({
    summary: 'Stream audit entries live (SSE)',
    description:
      'text/event-stream. Named events: `audit` carries one new entry, ' +
      "`heartbeat` is a periodic keep-alive. Scoped to the caller's tenant.",
  })
  @ApiOkResponse({
    description:
      'An open `text/event-stream`. Each `audit` event carries one AuditLogDto ' +
      'as JSON; `heartbeat` events carry `{ at }` and exist only to keep the ' +
      'connection alive. History is NOT replayed — load it from GET /admin/audit.',
    content: {
      'text/event-stream': {
        schema: { type: 'string' },
        example:
          'event: audit\n' +
          'data: {"id":"bee4d04a…","action":"DELETE","resource":"users","status":"SUCCESS"}\n\n' +
          'event: heartbeat\n' +
          'data: {"at":"2026-09-17T11:24:07.451Z"}\n\n',
      },
    },
  })
  stream(@CurrentUser() user: RequestUser): Observable<MessageEvent> {
    const scopedTenantId = tenantScope(user).tenantId;

    const entries = this.auditService.entries.pipe(
      filter((entry) => !scopedTenantId || entry.tenantId === scopedTenantId),
      map((entry) => ({ type: 'audit', data: entry }) as MessageEvent),
    );

    const heartbeat = interval(HEARTBEAT_MS).pipe(
      map(() => ({ type: 'heartbeat', data: { at: new Date().toISOString() } }) as MessageEvent),
    );

    return merge(entries, heartbeat);
  }
}
