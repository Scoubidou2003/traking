import { AuditListener } from '@/server/modules/audit/audit.listener';
import { AuditStatus } from '@prisma/client';
import { AuditAction } from '@/server/modules/audit/audit-actions';

describe('AuditListener', () => {
  it('forwards audit.record events to AuditService.log', () => {
    const audit = { log: jest.fn().mockResolvedValue(undefined) };
    const listener = new AuditListener(audit as never);

    const event = {
      action: AuditAction.LOGIN,
      actorUserId: 'a1',
      status: AuditStatus.SUCCESS,
    };
    listener.handleAuditRecord(event);

    expect(audit.log).toHaveBeenCalledWith(event);
  });
});
