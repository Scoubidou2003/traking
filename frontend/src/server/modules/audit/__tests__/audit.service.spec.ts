import 'reflect-metadata';
import { Test, TestingModule } from '@/server/core/testing';
import { ConfigService } from '@/server/config';
import { AuditStatus, Prisma } from '@prisma/client';
import { AuditService } from '@/server/modules/audit/audit.service';
import { PrismaService } from '@/server/db/prisma';
import { LoggerService } from '@/server/logging/logger';
import { ResourceNameRegistry } from '@/server/modules/audit/resource-name.registry';
import { AuditAction } from '@/server/modules/audit/audit-actions';

describe('AuditService', () => {
  let module: TestingModule | undefined;
  let service: AuditService;
  /** Value behind `audit.enabled` for the next {@link buildService} call. */
  let auditEnabled: boolean;

  const mockPrisma = {
    auditLog: {
      create: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    user: { findUnique: jest.fn().mockResolvedValue(null) },
    role: { findUnique: jest.fn().mockResolvedValue(null) },
    permission: { findUnique: jest.fn().mockResolvedValue(null) },
    tenant: { findUnique: jest.fn().mockResolvedValue(null) },
    // array form
    $transaction: jest.fn(async (arr: Promise<unknown>[]) => Promise.all(arr)),
  };

  const mockLogger = {
    log: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  };

  /** Name resolution is covered by the registry's own spec. */
  const mockResourceNames = {
    resolve: jest.fn().mockResolvedValue(null),
    register: jest.fn(),
    registerAliases: jest.fn(),
  };

  const mockConfigService = {
    get: jest.fn((key: string) => (key === 'audit.enabled' ? auditEnabled : undefined)),
  };

  /** (Re)builds the service against the current {@link auditEnabled} value. */
  const buildService = async (): Promise<AuditService> => {
    if (module) {
      await module.close();
      module = undefined;
    }
    module = await Test.createTestingModule({
      providers: [
        AuditService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: LoggerService, useValue: mockLogger },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: ResourceNameRegistry, useValue: mockResourceNames },
      ],
    }).compile();
    return module.get<AuditService>(AuditService);
  };

  beforeEach(async () => {
    auditEnabled = true;
    service = await buildService();
  });

  afterEach(async () => {
    if (module) {
      await module.close();
      module = undefined;
    }
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('AUDIT_ENABLED gate', () => {
    it('reads audit.enabled from configuration', () => {
      expect(mockConfigService.get).toHaveBeenCalledWith('audit.enabled');
      expect(service.enabled).toBe(true);
    });

    it('drops the entry without touching the database when disabled', async () => {
      auditEnabled = false;
      const disabled = await buildService();

      await disabled.log({
        action: AuditAction.LOGIN,
        actorUserId: 'a1',
        resource: 'role',
        resourceId: 'r9',
      });

      expect(disabled.enabled).toBe(false);
      expect(mockPrisma.auditLog.create).not.toHaveBeenCalled();
      // No name resolution either — the gate short-circuits before the lookups.
      expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
      expect(mockPrisma.role.findUnique).not.toHaveBeenCalled();
      expect(mockLogger.error).not.toHaveBeenCalled();
    });

    it('defaults to disabled when audit.enabled is absent from configuration', async () => {
      auditEnabled = undefined as unknown as boolean;
      const unconfigured = await buildService();

      expect(unconfigured.enabled).toBe(false);
    });

    it('still serves reads while disabled', async () => {
      auditEnabled = false;
      const disabled = await buildService();
      mockPrisma.auditLog.findMany.mockResolvedValue([{ id: 'existing' }]);
      mockPrisma.auditLog.count.mockResolvedValue(1);

      await expect(disabled.list({ page: 1, limit: 10 })).resolves.toEqual(
        expect.objectContaining({ data: [{ id: 'existing' }], total: 1 }),
      );
    });
  });

  describe('log', () => {
    it('persists an audit row with provided values', async () => {
      mockPrisma.auditLog.create.mockResolvedValue({});

      await service.log({
        action: AuditAction.LOGIN,
        actorUserId: 'a1',
        actorEmail: 'a@x.com',
        resource: 'account',
        resourceId: 'r1',
        status: AuditStatus.SUCCESS,
        ipAddress: '1.2.3.4',
        userAgent: 'agent',
      });

      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: AuditAction.LOGIN,
          actorUserId: 'a1',
          actorEmail: 'a@x.com',
          resource: 'account',
          resourceId: 'r1',
          status: AuditStatus.SUCCESS,
          ipAddress: '1.2.3.4',
          userAgent: 'agent',
        }),
      });
      expect(mockLogger.error).not.toHaveBeenCalled();
    });

    it('falls back to request ip/user-agent and defaults', async () => {
      mockPrisma.auditLog.create.mockResolvedValue({});
      const request = { ip: '9.9.9.9', get: jest.fn().mockReturnValue('ua') } as any;

      await service.log({ action: AuditAction.LOGIN_FAILED }, request);

      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          status: AuditStatus.SUCCESS,
          metadata: Prisma.JsonNull,
          ipAddress: '9.9.9.9',
          userAgent: 'ua',
          actorUserId: null,
        }),
      });
    });

    it('derives tenantId, actor name and tenant name from the actor', async () => {
      mockPrisma.auditLog.create.mockResolvedValue({});
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        tenantId: 't1',
        profile: { firstName: 'Jane', lastName: 'Doe' },
        tenant: { name: 'Acme' },
      });

      await service.log({ action: AuditAction.ACCOUNT_UPDATED, actorUserId: 'a1' });

      expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'a1' },
        select: {
          tenantId: true,
          profile: { select: { firstName: true, lastName: true } },
          tenant: { select: { name: true } },
        },
      });
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId: 't1',
          actorName: 'Jane Doe',
          tenantName: 'Acme',
        }),
      });
    });

    it('delegates the resource label to the registry and snapshots it', async () => {
      mockPrisma.auditLog.create.mockResolvedValue({});
      mockResourceNames.resolve.mockResolvedValueOnce('ADMIN');

      await service.log({
        action: AuditAction.ROLE_UPDATED,
        actorUserId: 'a1',
        resource: 'role',
        resourceId: 'r9',
      });

      expect(mockResourceNames.resolve).toHaveBeenCalledWith('role', 'r9');
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          resource: 'role',
          resourceId: 'r9',
          resourceName: 'ADMIN',
        }),
      });
    });

    it('still writes the row when the registry knows no name', async () => {
      mockPrisma.auditLog.create.mockResolvedValue({});
      mockResourceNames.resolve.mockResolvedValueOnce(null);

      await service.log({ action: 'INVOICE_ISSUED', resource: 'invoices', resourceId: 'i1' });

      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'INVOICE_ISSUED',
          resource: 'invoices',
          resourceName: null,
        }),
      });
    });

    it('lets an explicit tenantId override the actor tenant', async () => {
      mockPrisma.auditLog.create.mockResolvedValue({});
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        tenantId: 't1',
        profile: null,
        tenant: { name: 'Acme' },
      });

      await service.log({ action: AuditAction.LOGIN, actorUserId: 'a1', tenantId: 't9' });

      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ tenantId: 't9' }),
      });
    });

    it('uses caller-supplied names verbatim without any lookups', async () => {
      mockPrisma.auditLog.create.mockResolvedValue({});

      await service.log({
        action: AuditAction.FEATURE_FLAG_CREATED,
        actorUserId: 'sys1',
        tenantId: null,
        actorName: 'Root Operator',
        tenantName: 'Platform',
        resource: 'feature-flag',
        resourceId: 'beta',
        resourceName: 'beta',
      });

      expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
      expect(mockPrisma.role.findUnique).not.toHaveBeenCalled();
      expect(mockPrisma.tenant.findUnique).not.toHaveBeenCalled();
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId: null,
          actorName: 'Root Operator',
          tenantName: 'Platform',
          resourceName: 'beta',
        }),
      });
    });

    it('swallows and logs persistence errors without throwing', async () => {
      mockPrisma.auditLog.create.mockRejectedValue(new Error('db down'));

      await expect(service.log({ action: AuditAction.LOGIN })).resolves.toBeUndefined();

      expect(mockLogger.error).toHaveBeenCalled();
    });
  });

  describe('entries (live stream)', () => {
    it('emits the persisted row to subscribers', async () => {
      const created = { id: 'a1', action: AuditAction.LOGIN, tenantId: 't1' };
      mockPrisma.auditLog.create.mockResolvedValue(created);

      const received: unknown[] = [];
      const sub = service.entries.subscribe((entry) => received.push(entry));
      await service.log({ action: AuditAction.LOGIN });
      sub.unsubscribe();

      expect(received).toEqual([created]);
    });

    it('does not emit when the write fails', async () => {
      mockPrisma.auditLog.create.mockRejectedValue(new Error('db down'));

      const received: unknown[] = [];
      const sub = service.entries.subscribe((entry) => received.push(entry));
      await service.log({ action: AuditAction.LOGIN });
      sub.unsubscribe();

      expect(received).toEqual([]);
    });

    it('does not emit while the trail is disabled', async () => {
      auditEnabled = false;
      service = await buildService();

      const received: unknown[] = [];
      const sub = service.entries.subscribe((entry) => received.push(entry));
      await service.log({ action: AuditAction.LOGIN });
      sub.unsubscribe();

      expect(received).toEqual([]);
      expect(mockPrisma.auditLog.create).not.toHaveBeenCalled();
    });

    it('is hot — a late subscriber does not replay earlier entries', async () => {
      mockPrisma.auditLog.create.mockResolvedValue({ id: 'a1' });
      await service.log({ action: AuditAction.LOGIN });

      const received: unknown[] = [];
      const sub = service.entries.subscribe((entry) => received.push(entry));
      sub.unsubscribe();

      expect(received).toEqual([]);
    });
  });

  describe('list', () => {
    it('returns paginated results with no filters', async () => {
      const rows = [{ id: 'l1' }];
      mockPrisma.auditLog.findMany.mockResolvedValue(rows);
      mockPrisma.auditLog.count.mockResolvedValue(1);

      const result = await service.list({ page: 1, limit: 10 });

      expect(result).toEqual({ data: rows, total: 1, page: 1, limit: 10 });
      expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith({
        where: {},
        orderBy: { createdAt: 'desc' },
        skip: 0,
        take: 10,
      });
    });

    it('applies filters and pagination offset', async () => {
      mockPrisma.auditLog.findMany.mockResolvedValue([]);
      mockPrisma.auditLog.count.mockResolvedValue(0);
      const from = new Date('2024-01-01');
      const to = new Date('2024-02-01');

      await service.list({
        page: 2,
        limit: 5,
        action: AuditAction.LOGIN,
        actorUserId: 'a1',
        tenantId: 't1',
        status: AuditStatus.FAILURE,
        from,
        to,
      });

      expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith({
        where: {
          action: AuditAction.LOGIN,
          actorUserId: 'a1',
          tenantId: 't1',
          status: AuditStatus.FAILURE,
          createdAt: { gte: from, lte: to },
        },
        orderBy: { createdAt: 'desc' },
        skip: 5,
        take: 5,
      });
    });
  });
});
