import { Injectable } from '@/server/core/nest';
import { OnEvent } from '@/server/core/events';
import { AuditService } from '@/server/modules/audit/audit.service';
import { DomainEvent, type AuditRecordEvent } from '@/server/common/events/domain-events';

/**
 * Translates {@link DomainEvent.AUDIT_RECORD} events into audit rows. This is
 * the single subscriber that couples the audit subsystem to the rest of the
 * app — services emit the event and never depend on AuditService directly.
 *
 * The handler is fire-and-forget from the emitter's perspective, so the request
 * path is no longer blocked on the audit write (AuditService.log already
 * swallows persistence errors).
 */
@Injectable()
export class AuditListener {
  constructor(private readonly audit: AuditService) {}

  @OnEvent(DomainEvent.AUDIT_RECORD)
  handleAuditRecord(event: AuditRecordEvent): void {
    void this.audit.log(event);
  }
}
