import 'reflect-metadata';
import { Test, TestingModule } from '@/server/core/testing';
import { JwtService } from '@/server/core/jwt';
import { ConfigService } from '@/server/config';
import { AuthSupportService } from '@/server/modules/auth/services/auth-support.service';
import { RbacCacheService } from '@/server/modules/auth/services/rbac-cache.service';
import { PrismaService } from '@/server/db/prisma';
import { LoggerService } from '@/server/logging/logger';

describe('AuthSupportService — lockout', () => {
  let module: TestingModule;
  let service: AuthSupportService;

  const mockPrisma = { user: { update: jest.fn(), updateMany: jest.fn() } };
  const config: Record<string, number> = {
    'security.loginLockoutThreshold': 5,
    'security.loginLockoutDurationMinutes': 15,
    'security.loginLockoutMaxDurationMinutes': 60,
  };
  const mockConfig = {
    get: jest.fn((key: string, fallback?: unknown) => config[key] ?? fallback),
  };

  beforeEach(async () => {
    module = await Test.createTestingModule({
      providers: [
        AuthSupportService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: JwtService, useValue: {} },
        { provide: ConfigService, useValue: mockConfig },
        { provide: LoggerService, useValue: {} },
        { provide: RbacCacheService, useValue: {} },
      ],
    }).compile();
    service = module.get(AuthSupportService);
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
  });

  it('only counts the failure while under the threshold', async () => {
    mockPrisma.user.update.mockResolvedValue({ failedLoginAttempts: 4, lockoutCount: 0 });

    await service.recordFailedLoginAttempt('a1');

    expect(mockPrisma.user.update).toHaveBeenCalledWith({
      where: { id: 'a1' },
      data: { failedLoginAttempts: { increment: 1 } },
      select: { failedLoginAttempts: true, lockoutCount: true },
    });
    expect(mockPrisma.user.updateMany).not.toHaveBeenCalled();
  });

  it.each([
    [0, 15],
    [1, 30],
    [2, 60],
    [5, 60],
  ])(
    'after %i previous lockouts, locks for %i minutes once the threshold is reached',
    async (previous, minutes) => {
      mockPrisma.user.update.mockResolvedValue({ failedLoginAttempts: 5, lockoutCount: previous });
      const before = Date.now();

      await service.recordFailedLoginAttempt('a1');

      const call = mockPrisma.user.updateMany.mock.calls[0][0];
      expect(call.where).toEqual({ id: 'a1', failedLoginAttempts: { gte: 5 } });
      expect(call.data).toMatchObject({ failedLoginAttempts: 0, lockoutCount: { increment: 1 } });
      const lockMs = (call.data.lockedUntil as Date).getTime() - before;
      expect(lockMs).toBeGreaterThanOrEqual(minutes * 60_000);
      expect(lockMs).toBeLessThan(minutes * 60_000 + 5_000);
    },
  );
});
