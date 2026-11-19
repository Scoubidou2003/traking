import 'reflect-metadata';
import { Test, TestingModule } from '@/server/core/testing';
import { ConfigService } from '@/server/config';
import * as bcrypt from 'bcryptjs';
import { RegistrationService } from '@/server/modules/auth/services/registration.service';
import { AuthSupportService } from '@/server/modules/auth/services/auth-support.service';
import { PrismaService } from '@/server/db/prisma';
import { EmailService } from '@/server/modules/email/email.service';
import { LoggerService } from '@/server/logging/logger';
import { EventEmitter2 } from '@/server/core/events';
import { DomainEvent } from '@/server/common/events/domain-events';
import {
  BadRequestException,
  ConflictException,
} from '@/server/http/exceptions';

jest.mock('bcryptjs');

describe('RegistrationService', () => {
  let module: TestingModule;
  let service: RegistrationService;

  const txMock = {
    user: { create: jest.fn() },
    profile: { create: jest.fn() },
    userRole: { create: jest.fn() },
  };

  const mockPrisma = {
    user: { findUnique: jest.fn(), update: jest.fn() },
    role: { findUniqueOrThrow: jest.fn() },
    emailVerification: {
      updateMany: jest.fn(),
      create: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      findUnique: jest.fn(),
    },
    profile: { findUnique: jest.fn() },
    $transaction: jest.fn((arg: unknown) =>
      typeof arg === 'function'
        ? (arg as (tx: typeof txMock) => unknown)(txMock)
        : Promise.all(arg as Promise<unknown>[]),
    ),
  };
  const mockConfig = { get: jest.fn((_k: string, def?: unknown) => def) };
  const mockLogger = { log: jest.fn(), error: jest.fn() };
  const mockEmail = { sendEmailVerification: jest.fn() };
  const mockEvents = { emit: jest.fn() };
  const mockSupport = {
    findActiveAccountByEmail: jest.fn(),
    bcryptRounds: jest.fn().mockReturnValue(4),
    frontendUrl: jest.fn().mockReturnValue('http://localhost:3000'),
  };

  beforeEach(async () => {
    module = await Test.createTestingModule({
      providers: [
        RegistrationService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ConfigService, useValue: mockConfig },
        { provide: LoggerService, useValue: mockLogger },
        { provide: EmailService, useValue: mockEmail },
        { provide: EventEmitter2, useValue: mockEvents },
        { provide: AuthSupportService, useValue: mockSupport },
      ],
    }).compile();
    service = module.get(RegistrationService);
  });

  afterEach(async () => {
    if (module) await module.close();
    jest.clearAllMocks();
  });

  describe('register', () => {
    it('throws ConflictException when the email already exists', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: 'dup' });
      await expect(
        service.register({ email: 'dup@x.com', password: 'p' } as never, {}),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('creates the account, sends verification and audits', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hash');
      mockPrisma.role.findUniqueOrThrow.mockResolvedValue({ id: 'user-role' });
      txMock.user.create.mockResolvedValue({ id: 'a1', email: 'new@x.com' });
      txMock.profile.create.mockResolvedValue({});
      txMock.userRole.create.mockResolvedValue({});
      mockEmail.sendEmailVerification.mockResolvedValue({ success: true });

      const result = await service.register(
        { email: 'new@x.com', password: 'StrongPass1!', firstName: 'N' } as never,
        {},
      );

      expect(result).toEqual({ id: 'a1', email: 'new@x.com' });
      expect(mockEmail.sendEmailVerification).toHaveBeenCalled();
      expect(mockEvents.emit).toHaveBeenCalled();
    });
  });

  describe('verifyEmailByCode', () => {
    it('throws for an unknown account', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue(null);
      await expect(service.verifyEmailByCode('a@b.c', '123456')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('returns early when already verified', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue({ id: 'a1', isEmailVerified: true });
      await expect(service.verifyEmailByCode('a@b.c', '123456')).resolves.toBeUndefined();
      expect(mockPrisma.emailVerification.findFirst).not.toHaveBeenCalled();
    });

    it('throws once the attempt ceiling is reached', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue({ id: 'a1', isEmailVerified: false });
      mockPrisma.emailVerification.findFirst.mockResolvedValue({
        id: 'v1',
        code: '123456',
        attempts: 5,
        expiresAt: new Date(Date.now() + 60_000),
      });
      await expect(service.verifyEmailByCode('a@b.c', '123456')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('increments attempts on a wrong code', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue({ id: 'a1', isEmailVerified: false });
      mockPrisma.emailVerification.findFirst.mockResolvedValue({
        id: 'v1',
        code: '123456',
        attempts: 0,
        expiresAt: new Date(Date.now() + 60_000),
      });
      await expect(service.verifyEmailByCode('a@b.c', '000000')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(mockPrisma.emailVerification.update).toHaveBeenCalledWith({
        where: { id: 'v1' },
        data: { attempts: { increment: 1 } },
      });
    });

    it('marks verified on the correct code', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue({ id: 'a1', isEmailVerified: false });
      mockPrisma.emailVerification.findFirst.mockResolvedValue({
        id: 'v1',
        code: '123456',
        attempts: 0,
        expiresAt: new Date(Date.now() + 60_000),
      });
      mockPrisma.user.findUnique.mockResolvedValue({ email: 'a@b.c' });
      mockPrisma.user.update.mockResolvedValue({});

      await service.verifyEmailByCode('a@b.c', '123456');

      expect(mockPrisma.$transaction).toHaveBeenCalled();
      expect(mockEvents.emit).toHaveBeenCalled();
    });
  });

  describe('resendVerification', () => {
    it('is silent for an unknown or already-verified account', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue(null);
      await service.resendVerification('a@b.c');
      expect(mockEmail.sendEmailVerification).not.toHaveBeenCalled();
    });
  });
});
