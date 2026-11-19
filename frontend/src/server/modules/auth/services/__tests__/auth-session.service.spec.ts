import 'reflect-metadata';
import { Test, TestingModule } from '@/server/core/testing';
import { JwtService } from '@/server/core/jwt';
import { ConfigService } from '@/server/config';
import { UserType, LoginMethod, MfaCodePurpose, MfaMethod } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuthSessionService } from '@/server/modules/auth/services/auth-session.service';
import { AuthSupportService } from '@/server/modules/auth/services/auth-support.service';
import { MfaService } from '@/server/modules/auth/services/mfa.service';
import { PrismaService } from '@/server/db/prisma';
import { LoggerService } from '@/server/logging/logger';
import { EventEmitter2 } from '@/server/core/events';
import { DomainEvent } from '@/server/common/events/domain-events';
import {
  AccountLockedException,
  UnauthorizedException,
} from '@/server/http/exceptions';

jest.mock('bcryptjs');

describe('AuthSessionService', () => {
  let module: TestingModule;
  let service: AuthSessionService;

  const txMock = {
    refreshToken: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    user: { findFirst: jest.fn() },
  };

  const mockPrisma = {
    user: { update: jest.fn(), findUnique: jest.fn(), findFirst: jest.fn() },
    refreshToken: { updateMany: jest.fn() },
    $transaction: jest.fn((arg: unknown) =>
      typeof arg === 'function'
        ? (arg as (tx: typeof txMock) => unknown)(txMock)
        : Promise.all(arg as Promise<unknown>[]),
    ),
  };

  const mockJwt = { verify: jest.fn(), sign: jest.fn().mockReturnValue('signed') };
  const mockConfig = { getOrThrow: jest.fn().mockReturnValue('refresh-secret'), get: jest.fn() };
  const mockLogger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
  const mockEvents = { emit: jest.fn() };
  const mockSupport = {
    findActiveAccountByEmail: jest.fn(),
    recordFailedLoginAttempt: jest.fn(),
    assembleRequestUser: jest.fn(),
    issueTokens: jest.fn(),
    signAccessToken: jest.fn(),
    signRefreshToken: jest.fn(),
    refreshExpiry: jest.fn(),
    isPrivileged: jest.fn().mockReturnValue(false),
  };
  const mockMfa = {
    resolveChallenge: jest.fn(),
    verifyCode: jest.fn(),
    sendEmailCode: jest.fn(),
  };

  const verifiedAccount = {
    id: 'a1',
    email: 'a@b.c',
    password: 'hashed',
    isActive: true,
    isEmailVerified: true,
    lockedUntil: null,
    loginMethod: LoginMethod.PASSWORD,
  };
  const requestUser = { id: 'a1', email: 'a@b.c', type: UserType.MEMBER };

  beforeEach(async () => {
    module = await Test.createTestingModule({
      providers: [
        AuthSessionService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: JwtService, useValue: mockJwt },
        { provide: ConfigService, useValue: mockConfig },
        { provide: LoggerService, useValue: mockLogger },
        { provide: EventEmitter2, useValue: mockEvents },
        { provide: AuthSupportService, useValue: mockSupport },
        { provide: MfaService, useValue: mockMfa },
      ],
    }).compile();
    service = module.get(AuthSessionService);
  });

  afterEach(async () => {
    if (module) await module.close();
    jest.clearAllMocks();
  });

  describe('validateForLogin', () => {
    it('returns null and audits unknown_email when no account exists', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue(null);
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      const result = await service.validateForLogin('nobody@x.com', 'pw');

      expect(result).toBeNull();
      expect(mockEvents.emit).toHaveBeenCalledWith(
        DomainEvent.AUDIT_RECORD,
        expect.objectContaining({ metadata: { reason: 'unknown_email' } }),
      );
      expect(mockSupport.recordFailedLoginAttempt).not.toHaveBeenCalled();
    });

    it('records a failed attempt and returns null on a bad password', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue(verifiedAccount);
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      const result = await service.validateForLogin('a@b.c', 'wrong');

      expect(result).toBeNull();
      expect(mockSupport.recordFailedLoginAttempt).toHaveBeenCalledWith('a1');
      expect(mockEvents.emit).toHaveBeenCalledWith(
        DomainEvent.AUDIT_RECORD,
        expect.objectContaining({ metadata: { reason: 'bad_credentials' } }),
      );
    });

    it.each(['correct', 'wrong'])(
      'refuses a locked account before checking the password (%s password)',
      async (password) => {
        mockSupport.findActiveAccountByEmail.mockResolvedValue({
          ...verifiedAccount,
          lockedUntil: new Date(Date.now() + 60_000),
        });
        (bcrypt.compare as jest.Mock).mockResolvedValue(password === 'correct');

        await expect(service.validateForLogin('a@b.c', password)).rejects.toBeInstanceOf(
          AccountLockedException,
        );
        // Same reply either way: no oracle, and no extra count while locked.
        expect(bcrypt.compare).not.toHaveBeenCalled();
        expect(mockSupport.recordFailedLoginAttempt).not.toHaveBeenCalled();
        expect(mockEvents.emit).toHaveBeenCalledWith(
          DomainEvent.AUDIT_RECORD,
          expect.objectContaining({ metadata: { reason: 'locked' } }),
        );
      },
    );

    it('checks the password normally once the lock has expired', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue({
        ...verifiedAccount,
        lockedUntil: new Date(Date.now() - 1_000),
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(service.validateForLogin('a@b.c', 'wrong')).resolves.toBeNull();
      expect(mockSupport.recordFailedLoginAttempt).toHaveBeenCalledWith('a1');
    });

    it('throws when the account is disabled', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue({
        ...verifiedAccount,
        isActive: false,
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      await expect(service.validateForLogin('a@b.c', 'correct')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('throws when the email is not verified', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue({
        ...verifiedAccount,
        isEmailVerified: false,
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      await expect(service.validateForLogin('a@b.c', 'correct')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('throws for an OTP-only account even with a correct password', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue({
        ...verifiedAccount,
        loginMethod: LoginMethod.OTP,
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      await expect(service.validateForLogin('a@b.c', 'correct')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('returns the request user on success WITHOUT resetting the lockout yet', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue(verifiedAccount);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      mockPrisma.user.update.mockResolvedValue({});
      mockSupport.assembleRequestUser.mockResolvedValue(requestUser);

      const result = await service.validateForLogin('a@b.c', 'correct');

      // The second factor may still be pending: a correct password alone must
      // not hand out fresh code guesses by clearing the counters.
      expect(mockPrisma.user.update).not.toHaveBeenCalled();
      expect(result).toBe(requestUser);
    });
  });

  describe('beginLogin', () => {
    const ctx = { ipAddress: '1.1.1.1' };
    const user = { ...requestUser, rank: 100 } as never;

    it('issues tokens when no second factor applies', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ mfaEnabled: false, mfaMethod: 'EMAIL' });
      mockMfa.resolveChallenge.mockReturnValue({ required: false, method: MfaMethod.EMAIL });
      mockSupport.issueTokens.mockResolvedValue({ accessToken: 'at' });

      const outcome = await service.beginLogin(user, ctx);

      expect(outcome.kind).toBe('tokens');
      expect(mockMfa.sendEmailCode).not.toHaveBeenCalled();
    });

    it('returns an email challenge and mails the sign-in code', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ mfaEnabled: true, mfaMethod: 'EMAIL' });
      mockMfa.resolveChallenge.mockReturnValue({ required: true, method: MfaMethod.EMAIL });

      const outcome = await service.beginLogin(user, ctx);

      expect(outcome).toEqual({ kind: 'mfa', challengeToken: 'signed', method: MfaMethod.EMAIL });
      expect(mockMfa.sendEmailCode).toHaveBeenCalledWith('a1', MfaCodePurpose.LOGIN);
      expect(mockSupport.issueTokens).not.toHaveBeenCalled();
    });

    it('returns a TOTP challenge without mailing anything', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ mfaEnabled: true, mfaMethod: 'TOTP' });
      mockMfa.resolveChallenge.mockReturnValue({ required: true, method: MfaMethod.TOTP });

      const outcome = await service.beginLogin(user, ctx);

      expect(outcome).toEqual({ kind: 'mfa', challengeToken: 'signed', method: MfaMethod.TOTP });
      expect(mockMfa.sendEmailCode).not.toHaveBeenCalled();
    });
  });

  describe('completeMfaLogin', () => {
    it('rejects a wrong code for a sign-in challenge', async () => {
      mockJwt.verify.mockReturnValue({ sub: 'a1', purpose: 'mfa_challenge' });
      mockMfa.verifyCode.mockResolvedValue(false);

      await expect(service.completeMfaLogin('tok', '000000', {})).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(mockMfa.verifyCode).toHaveBeenCalledWith('a1', '000000', MfaCodePurpose.LOGIN);
    });

    it('rejects a token minted for another purpose', async () => {
      mockJwt.verify.mockReturnValue({ sub: 'a1', purpose: 'step_up' });
      await expect(service.completeMfaLogin('tok', '123456', {})).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(mockMfa.verifyCode).not.toHaveBeenCalled();
    });
  });

  describe('issueStepUpToken', () => {
    const user = { ...requestUser, rank: 10 } as never;

    beforeEach(() => {
      mockPrisma.user.findFirst.mockResolvedValue({
        password: 'hashed',
        mfaEnabled: true,
        mfaMethod: 'EMAIL',
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      mockConfig.get.mockReturnValue(10);
    });

    it('requires a step-up code when 2FA applies', async () => {
      mockMfa.resolveChallenge.mockReturnValue({ required: true, method: MfaMethod.EMAIL });
      await expect(service.issueStepUpToken(user, 'pw')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );

      mockMfa.verifyCode.mockResolvedValue(true);
      await expect(service.issueStepUpToken(user, 'pw', '123456')).resolves.toEqual(
        expect.objectContaining({ token: 'signed' }),
      );
      expect(mockMfa.verifyCode).toHaveBeenCalledWith('a1', '123456', MfaCodePurpose.STEP_UP);
    });

    it('accepts the password alone when 2FA does not apply', async () => {
      mockMfa.resolveChallenge.mockReturnValue({ required: false, method: MfaMethod.EMAIL });
      await expect(service.issueStepUpToken(user, 'pw')).resolves.toEqual(
        expect.objectContaining({ token: 'signed' }),
      );
      expect(mockMfa.verifyCode).not.toHaveBeenCalled();
    });
  });

  describe('resolveAuthenticatedUser', () => {
    it('throws when the account can no longer be assembled', async () => {
      mockSupport.assembleRequestUser.mockResolvedValue(null);
      await expect(
        service.resolveAuthenticatedUser({ sub: 'gone' } as never),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('refreshTokens', () => {
    it('throws when the JWT does not verify', async () => {
      mockJwt.verify.mockImplementation(() => {
        throw new Error('bad');
      });
      await expect(service.refreshTokens('raw', {})).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('detects reuse of a rotated token and revokes every active session', async () => {
      mockJwt.verify.mockReturnValue({ sub: 'a1', jti: 'jti' });
      txMock.refreshToken.findUnique.mockResolvedValue({
        id: 'r1',
        userId: 'a1',
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: new Date(),
        replacedById: 'r2',
      });

      await expect(service.refreshTokens('raw', {})).rejects.toBeInstanceOf(UnauthorizedException);
      // Revocation must run OUTSIDE the rotation transaction (which rolls back on
      // the reuse throw), i.e. against the top-level prisma client — otherwise the
      // account-wide revoke is undone. Regression guard for that bug.
      expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'a1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
      expect(txMock.refreshToken.updateMany).not.toHaveBeenCalled();
    });

    it('rotates the token on the happy path', async () => {
      mockJwt.verify.mockReturnValue({ sub: 'a1', jti: 'jti' });
      txMock.refreshToken.findUnique.mockResolvedValue({
        id: 'r1',
        userId: 'a1',
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
        replacedById: null,
      });
      txMock.user.findFirst.mockResolvedValue({ id: 'a1', isActive: true });
      txMock.refreshToken.create.mockResolvedValue({ id: 'r2' });
      txMock.refreshToken.update.mockResolvedValue({});
      txMock.refreshToken.updateMany.mockResolvedValue({ count: 1 });
      mockSupport.refreshExpiry.mockReturnValue(new Date(Date.now() + 86_400_000));
      mockSupport.assembleRequestUser.mockResolvedValue(requestUser);
      mockSupport.signAccessToken.mockReturnValue('access');
      mockSupport.signRefreshToken.mockReturnValue('refresh');

      const pair = await service.refreshTokens('raw', {});

      expect(pair.accessToken).toBe('access');
      expect(pair.refreshToken).toBe('refresh');
      // Claimed atomically (only one concurrent refresh wins), then linked.
      expect(txMock.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { id: 'r1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
      expect(txMock.refreshToken.update).toHaveBeenCalledWith({
        where: { id: 'r1' },
        data: { replacedById: 'r2' },
      });
    });

    it('refuses the loser of two concurrent refreshes with the same token', async () => {
      mockJwt.verify.mockReturnValue({ sub: 'a1', jti: 'jti' });
      txMock.refreshToken.findUnique.mockResolvedValue({
        id: 'r1',
        userId: 'a1',
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
        replacedById: null,
      });
      txMock.user.findFirst.mockResolvedValue({ id: 'a1', isActive: true });
      txMock.refreshToken.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.refreshTokens('raw', {})).rejects.toBeInstanceOf(UnauthorizedException);
      expect(txMock.refreshToken.create).not.toHaveBeenCalled();
    });

    it('rejects when the account is no longer active', async () => {
      mockJwt.verify.mockReturnValue({ sub: 'a1', jti: 'jti' });
      txMock.refreshToken.findUnique.mockResolvedValue({
        id: 'r1',
        userId: 'a1',
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
        replacedById: null,
      });
      txMock.user.findFirst.mockResolvedValue({ id: 'a1', isActive: false });

      await expect(service.refreshTokens('raw', {})).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('logout', () => {
    it('is a no-op without a token', async () => {
      await service.logout(undefined);
      expect(mockPrisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });

    it('revokes the matching token and audits when an actor is given', async () => {
      mockJwt.verify.mockReturnValue({ jti: 'jti' });
      mockPrisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

      await service.logout('raw', { id: 'a1', email: 'a@b.c' } as never);

      expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalled();
      expect(mockEvents.emit).toHaveBeenCalled();
    });
  });
});
