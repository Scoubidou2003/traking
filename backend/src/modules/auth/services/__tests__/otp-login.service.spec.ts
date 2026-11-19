import 'reflect-metadata';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { UserType, LoginMethod } from '@prisma/client';
import { OtpLoginService } from '../otp-login.service';
import { AuthSupportService } from '../auth-support.service';
import { PrismaService } from '../../../database/prisma.service';
import { EmailService } from '../../../email/email.service';
import { LoggerService } from '../../../../common/logging/logger.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DomainEvent } from '../../../../common/events/domain-events';
import { SMS_PROVIDER } from '../../../sms/sms.types';
import {
  AccountLockedException,
  UnauthorizedException,
} from '../../../../common/exceptions/custom-exceptions';

describe('OtpLoginService', () => {
  let module: TestingModule;
  let service: OtpLoginService;

  const mockPrisma = {
    loginOtp: { findFirst: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    user: { update: jest.fn() },
    $transaction: jest.fn(async (arr: Promise<unknown>[]) => Promise.all(arr)),
  };
  const mockConfig = { get: jest.fn((_k: string, def?: unknown) => def) };
  const mockLogger = { warn: jest.fn(), error: jest.fn() };
  const mockEmail = { sendLoginOtpEmail: jest.fn() };
  const mockEvents = { emit: jest.fn() };
  const mockSms = { send: jest.fn() };
  const mockSupport = {
    findActiveAccountByEmail: jest.fn(),
    recordFailedLoginAttempt: jest.fn(),
    assembleRequestUser: jest.fn(),
  };

  const otpAccount = {
    id: 'a1',
    email: 'a@b.c',
    isActive: true,
    lockedUntil: null,
    loginMethod: LoginMethod.OTP,
  };

  beforeEach(async () => {
    module = await Test.createTestingModule({
      providers: [
        OtpLoginService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ConfigService, useValue: mockConfig },
        { provide: LoggerService, useValue: mockLogger },
        { provide: EmailService, useValue: mockEmail },
        { provide: EventEmitter2, useValue: mockEvents },
        { provide: SMS_PROVIDER, useValue: mockSms },
        { provide: AuthSupportService, useValue: mockSupport },
      ],
    }).compile();
    service = module.get(OtpLoginService);
  });

  afterEach(async () => {
    if (module) await module.close();
    jest.clearAllMocks();
  });

  describe('verifyLoginOtp', () => {
    it('throws and audits when no OTP-eligible account exists', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue(null);
      await expect(service.verifyLoginOtp('a@b.c', '123456', {})).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(mockEvents.emit).toHaveBeenCalled();
    });

    it('throws for a PASSWORD-only account', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue({
        ...otpAccount,
        loginMethod: LoginMethod.PASSWORD,
      });
      await expect(service.verifyLoginOtp('a@b.c', '123456', {})).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('throws when the account is locked', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue({
        ...otpAccount,
        lockedUntil: new Date(Date.now() + 60_000),
      });
      await expect(service.verifyLoginOtp('a@b.c', '123456', {})).rejects.toBeInstanceOf(
        AccountLockedException,
      );
      expect(mockPrisma.loginOtp.findFirst).not.toHaveBeenCalled();
    });

    it('throws when there is no active or unexpired code', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue(otpAccount);
      mockPrisma.loginOtp.findFirst.mockResolvedValue(null);
      await expect(service.verifyLoginOtp('a@b.c', '123456', {})).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('consumes the code and throws once the attempt ceiling is hit', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue(otpAccount);
      mockPrisma.loginOtp.findFirst.mockResolvedValue({
        id: 'o1',
        code: '123456',
        attempts: 5,
        expiresAt: new Date(Date.now() + 60_000),
      });

      // The atomic "spend one attempt" finds no row under the ceiling.
      mockPrisma.loginOtp.updateMany.mockResolvedValueOnce({ count: 0 });
      mockPrisma.loginOtp.updateMany.mockResolvedValueOnce({ count: 1 });

      await expect(service.verifyLoginOtp('a@b.c', '123456', {})).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(mockPrisma.loginOtp.updateMany).toHaveBeenLastCalledWith({
        where: { id: 'o1', usedAt: null },
        data: { usedAt: expect.any(Date) },
      });
    });

    it('increments attempts and records a failed login on a wrong code', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue(otpAccount);
      mockPrisma.loginOtp.findFirst.mockResolvedValue({
        id: 'o1',
        code: '123456',
        attempts: 1,
        expiresAt: new Date(Date.now() + 60_000),
      });

      mockPrisma.loginOtp.updateMany.mockResolvedValueOnce({ count: 1 });

      await expect(service.verifyLoginOtp('a@b.c', '000000', {})).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      // The attempt is spent atomically before the comparison.
      expect(mockPrisma.loginOtp.updateMany).toHaveBeenCalledWith({
        where: { id: 'o1', usedAt: null, attempts: { lt: 5 } },
        data: { attempts: { increment: 1 } },
      });
      expect(mockSupport.recordFailedLoginAttempt).toHaveBeenCalledWith('a1');
    });

    it('consumes the code and returns the user on a correct code', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue(otpAccount);
      mockPrisma.loginOtp.findFirst.mockResolvedValue({
        id: 'o1',
        code: '123456',
        attempts: 0,
        expiresAt: new Date(Date.now() + 60_000),
      });
      const user = { id: 'a1', type: UserType.MEMBER };
      mockSupport.assembleRequestUser.mockResolvedValue(user);

      mockPrisma.loginOtp.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.verifyLoginOtp('a@b.c', '123456', {});

      expect(result).toBe(user);
      // Single use: consumed with a guarded update.
      expect(mockPrisma.loginOtp.updateMany).toHaveBeenLastCalledWith({
        where: { id: 'o1', usedAt: null },
        data: { usedAt: expect.any(Date) },
      });
    });
  });
});
