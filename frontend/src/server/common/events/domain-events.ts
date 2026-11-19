import { AuditStatus, Prisma } from '@prisma/client';
import type { AuditActionName } from '@/server/modules/audit/audit-actions';

/**
 * In-process domain events (via @nestjs/event-emitter).
 *
 * Services emit these instead of calling cross-cutting subsystems directly, so
 * the request path stays decoupled from audit/notification concerns and new
 * reactions can subscribe without touching the emitting service.
 */
export const DomainEvent = {
  /** A security-relevant action to be recorded in the audit log. */
  AUDIT_RECORD: 'audit.record',
} as const;

/** Payload for {@link DomainEvent.AUDIT_RECORD} — mirrors AuditService.AuditEntry. */
export interface AuditRecordEvent {
  action: AuditActionName;
  actorUserId?: string;
  actorEmail?: string;
  /** Actor display name. Omit to let AuditService resolve it from the actor. */
  actorName?: string | null;
  /**
   * Tenant the action belongs to. Omit to let AuditService derive it from the
   * actor; pass `null` explicitly for a platform-level (SYSTEM) action.
   */
  tenantId?: string | null;
  /** Tenant name. Omit to let AuditService resolve it from `tenantId`. */
  tenantName?: string | null;
  resource?: string;
  resourceId?: string;
  /** Resource label. Omit to let AuditService resolve it from `resource`+`resourceId`. */
  resourceName?: string | null;
  status?: AuditStatus;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string;
  userAgent?: string;
}
