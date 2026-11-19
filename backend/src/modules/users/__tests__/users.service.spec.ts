import 'reflect-metadata';
import { Test, TestingModule } from '@nestjs/testing';
import { LoginMethod, UserType } from '@prisma/client';
import { UsersService } from '../users.service';
import { PrismaService } from '../../database/prisma.service';
import { ConfigService } from '@nestjs/config';
import { LoggerService } from '../../../common/logging/logger.service';
import { EmailService } from '../../email/email.service';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '../../../common/exceptions/custom-exceptions';

describe('UsersService', () => {
  let module: TestingModule;
  let service: UsersService;

  const txMock = {
    user: { create: jest.fn(), update: jest.fn() },
    profile: { create: jest.fn(), update: jest.fn() },
    userRole: { createMany: jest.fn(), deleteMany: jest.fn() },
    refreshToken: { updateMany: jest.fn() },
  };

  const mockPrisma = {
    user: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
      delete: jest.fn(),
    },
    profile: { update: jest.fn() },
    role: { findMany: jest.fn() },
    $transaction: jest.fn((arg: unknown) =>
      typeof arg === 'function'
        ? (arg as (tx: typeof txMock) => unknown)(txMock)
        : Promise.all(arg as Promise<unknown>[]),
    ),
  };

  const mockConfig = {
    get: jest.fn((key: string, def?: unknown) => {
      if (key === 'security.bcryptRounds') return 4;
      if (key === 'app.frontendUrl') return 'http://localhost:3000';
      return def;
    }),
  };

  const mockLogger = { log: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() };
  const mockEmail = { sendEmail: jest.fn(), sendOtpAdminInviteEmail: jest.fn() };

  // Authority is rank-based now (SUPER_ADMIN=80, ADMIN=60, USER=10).
  const superActor = {
    id: 'super1',
    email: 'super@x.com',
    rank: 80,
    permissions: ['users:create'],
  } as never;
  const adminActor = { id: 'admin1', email: 'admin@x.com', rank: 60 } as never;

  // A manageable, low-rank target (a plain member).
  const memberTarget = { userRoles: [{ role: { rank: 10 } }] };

  const projectedAccount = {
    id: 'acc1',
    email: 'new@x.com',
    type: UserType.MEMBER,
    isActive: true,
    isEmailVerified: true,
    mustChangePassword: true,
    loginMethod: LoginMethod.PASSWORD,
    lastLoginAt: null,
    createdAt: new Date(),
    profile: { firstName: 'N', lastName: 'U' },
    userRoles: [],
  };

  beforeEach(async () => {
    module = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ConfigService, useValue: mockConfig },
        { provide: LoggerService, useValue: mockLogger },
        { provide: EmailService, useValue: mockEmail },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  afterEach(async () => {
    if (module) await module.close();
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getOwnProfile', () => {
    it('returns a flattened profile', async () => {
      const createdAt = new Date('2024-01-01');
      mockPrisma.user.findFirst.mockResolvedValue({
        id: 'a1',
        email: 'a@b.c',
        type: UserType.MEMBER,
        isEmailVerified: true,
        createdAt,
        profile: { firstName: 'Ann', lastName: 'Lee', phone: '123', avatar: 'av.png', bio: 'hi' },
      });

      const result = await service.getOwnProfile('a1');

      expect(result).toEqual({
        id: 'a1',
        email: 'a@b.c',
        type: UserType.MEMBER,
        isEmailVerified: true,
        firstName: 'Ann',
        lastName: 'Lee',
        phone: '123',
        avatar: 'av.png',
        bio: 'hi',
        createdAt,
      });
    });

    it('throws NotFoundException when the user is missing', async () => {
      mockPrisma.user.findFirst.mockResolvedValue(null);
      await expect(service.getOwnProfile('a1')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('updateOwnProfile', () => {
    it('updates only the provided fields', async () => {
      mockPrisma.profile.update.mockResolvedValue({});
      await service.updateOwnProfile('a1', { firstName: 'New', bio: 'b' } as never);
      expect(mockPrisma.profile.update).toHaveBeenCalledWith({
        where: { userId: 'a1' },
        data: { firstName: 'New', bio: 'b' },
      });
    });
  });

  describe('list', () => {
    it('paginates and projects users', async () => {
      mockPrisma.user.findMany.mockResolvedValue([projectedAccount]);
      mockPrisma.user.count.mockResolvedValue(1);

      const result = await service.list({ page: 1, limit: 20 });

      expect(result.total).toBe(1);
      expect(result.data[0]).toEqual(
        expect.objectContaining({ id: 'acc1', type: UserType.MEMBER, roles: [] }),
      );
    });
  });

  describe('create', () => {
    it('forbids granting a role at/above the actor’s own rank', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      // admin (60) tries to grant a SUPER_ADMIN role (80)
      mockPrisma.role.findMany.mockResolvedValue([
        { id: 'r-super', name: 'SUPER_ADMIN', rank: 80, permissions: [] },
      ]);
      await expect(
        service.create({ email: 'x@x.com', roleIds: ['r-super'] } as never, adminActor),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('throws ConflictException on a duplicate email', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: 'dup' });
      await expect(
        service.create({ email: 'dup@x.com' } as never, superActor),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('creates a staff user (elevated role) and sends an invite email', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.role.findMany.mockResolvedValue([
        { id: 'r-admin', name: 'ADMIN', rank: 60, permissions: [] },
      ]);
      txMock.user.create.mockResolvedValue({ id: 'acc1', email: 'new@x.com' });
      txMock.profile.create.mockResolvedValue({});
      mockEmail.sendEmail.mockResolvedValue({ success: true });
      mockPrisma.user.findFirst.mockResolvedValue(projectedAccount);

      const result = await service.create(
        { email: 'new@x.com', roleIds: ['r-admin'], firstName: 'N', lastName: 'U' } as never,
        superActor,
      );

      expect(result.id).toBe('acc1');
      expect(mockEmail.sendEmail).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'new@x.com', template: 'admin-invite' }),
      );
    });

    it('does not send any email when creating a plain member (no elevated role)', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.role.findMany.mockResolvedValue([
        { id: 'r-user', name: 'USER', rank: 10, permissions: [] },
      ]);
      txMock.user.create.mockResolvedValue({ id: 'acc1', email: 'user@x.com' });
      txMock.profile.create.mockResolvedValue({});
      mockPrisma.user.findFirst.mockResolvedValue(projectedAccount);

      await service.create({ email: 'user@x.com', roleIds: ['r-user'] } as never, superActor);

      expect(mockEmail.sendEmail).not.toHaveBeenCalled();
      expect(mockEmail.sendOtpAdminInviteEmail).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('updates profile and account fields for a lower-ranked target', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce({ id: 'acc1', profile: {}, ...memberTarget });
      txMock.profile.update.mockResolvedValue({});
      txMock.user.update.mockResolvedValue({});
      mockPrisma.user.findFirst.mockResolvedValueOnce(projectedAccount);

      await service.update('acc1', { firstName: 'New', isActive: false } as never, superActor);

      expect(txMock.user.update).toHaveBeenCalled();
      expect(txMock.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'acc1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('forbids managing a target of equal/higher rank', async () => {
      mockPrisma.user.findFirst.mockResolvedValue({
        id: 'acc1',
        profile: {},
        userRoles: [{ role: { rank: 80 } }], // SUPER_ADMIN target
      });
      await expect(
        service.update('acc1', { firstName: 'X' } as never, adminActor),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('hardDelete', () => {
    it('deletes a lower-ranked user', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: 'acc1', ...memberTarget });
      mockPrisma.user.delete.mockResolvedValue({});
      await service.hardDelete('acc1', superActor);
      expect(mockPrisma.user.delete).toHaveBeenCalledWith({ where: { id: 'acc1' } });
    });

    it('forbids deleting a target of equal/higher rank', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'acc1',
        userRoles: [{ role: { rank: 80 } }],
      });
      await expect(service.hardDelete('acc1', adminActor)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('forbids deleting your own account', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: 'super1', userRoles: [] });
      await expect(service.hardDelete('super1', superActor)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });
  });

  describe('setRoles — no escalation through custom roles', () => {
    it('refuses a low-rank role that carries a permission the actor lacks', async () => {
      mockPrisma.user.findFirst.mockResolvedValue({ id: 'u1', ...memberTarget });
      mockPrisma.role.findMany.mockResolvedValue([
        {
          id: 'r-x',
          name: 'Sneaky',
          rank: 0,
          permissions: [{ permission: { name: 'tenants:manage' } }],
        },
      ]);
      await expect(
        service.setRoles('u1', { roleIds: ['r-x'] } as never, superActor),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('setRoles', () => {
    it('replaces the roles of a lower-ranked user', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce({ id: 'acc1', ...memberTarget });
      mockPrisma.role.findMany.mockResolvedValue([
        { id: 'r1', name: 'Editor', rank: 20, permissions: [] },
      ]);
      txMock.userRole.deleteMany.mockResolvedValue({ count: 0 });
      txMock.userRole.createMany.mockResolvedValue({ count: 1 });
      mockPrisma.user.findFirst.mockResolvedValueOnce(projectedAccount);

      await service.setRoles('acc1', { roleIds: ['r1'] } as never, superActor);

      expect(txMock.userRole.deleteMany).toHaveBeenCalledWith({ where: { userId: 'acc1' } });
      expect(txMock.userRole.createMany).toHaveBeenCalledWith({
        data: [{ userId: 'acc1', roleId: 'r1', createdBy: 'super1' }],
      });
    });

    it('forbids granting a role at/above the actor’s own rank', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce({ id: 'acc1', ...memberTarget });
      mockPrisma.role.findMany.mockResolvedValue([
        { id: 'r1', name: 'SUPER_ADMIN', rank: 80, permissions: [] },
      ]);
      await expect(
        service.setRoles('acc1', { roleIds: ['r1'] } as never, adminActor),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });
});
