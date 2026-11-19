import 'reflect-metadata';
import { MfaCodePurpose, MfaMethod } from '@prisma/client';
import { generateSecret, generateSync } from 'otplib';
import { MfaService } from '@/server/modules/auth/services/mfa.service';
import { encryptMfaSecret } from '@/server/common/crypto/mfa-crypto.util';
import {
  BadRequestException,
  ConflictException,
} from '@/server/http/exceptions';
import { hashToken } from '@/server/modules/auth/utils/token.utils';

const KEY = 'unit-test-mfa-key-at-least-16-chars';

describe('MfaService', () => {
  let service: MfaService;
  let requiredForPrivileged: boolean;
  const user = { update: jest.fn(), findFirst: jest.fn() };
  const mfaCode = {
    findFirst: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    create: jest.fn(),
  };
  const prisma = {
    user,
    mfaCode,
    $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
  } as never;
  const config = {
    getOrThrow: jest.fn().mockReturnValue(KEY),
    get: jest.fn((key: string, fallback: unknown) =>
      key === 'security.mfaRequiredForPrivileged' ? requiredForPrivileged : fallback,
    ),
  } as never;
  const logger = { error: jest.fn() } as never;
  const email = { sendLoginOtpEmail: jest.fn().mockResolvedValue({ success: true }) };

  beforeEach(() => {
    jest.clearAllMocks();
    requiredForPrivileged = false;
    service = new MfaService(prisma, config, logger, email as never);
  });

  describe('policy', () => {
    it('does not force MFA on anyone by default', () => {
      expect(service.isMfaRequiredForRank(100)).toBe(false);
      expect(service.isMfaRequiredForRank(10)).toBe(false);
    });

    it('forces MFA on staff and above when the policy flag is on', () => {
      requiredForPrivileged = true;
      expect(service.isMfaRequiredForRank(60)).toBe(true);
      expect(service.isMfaRequiredForRank(100)).toBe(true);
      expect(service.isMfaRequiredForRank(10)).toBe(false);
    });

    it('challenges a forced user who never opted in with email', () => {
      requiredForPrivileged = true;
      expect(
        service.resolveChallenge({ mfaEnabled: false, mfaMethod: MfaMethod.TOTP }, 100),
      ).toEqual({ required: true, method: MfaMethod.EMAIL });
    });

    it('uses the confirmed method for an opted-in user', () => {
      expect(service.resolveChallenge({ mfaEnabled: true, mfaMethod: MfaMethod.TOTP }, 10)).toEqual(
        { required: true, method: MfaMethod.TOTP },
      );
    });

    it('does not challenge an unforced user who never opted in', () => {
      expect(
        service.resolveChallenge({ mfaEnabled: false, mfaMethod: MfaMethod.EMAIL }, 100).required,
      ).toBe(false);
    });
  });

  describe('enableEmail', () => {
    it('turns MFA on with the email method', async () => {
      user.findFirst.mockResolvedValue({ mfaEnabled: false, mfaMethod: MfaMethod.EMAIL });
      await service.enableEmail('u1');
      expect(user.update.mock.calls[0][0].data).toEqual(
        expect.objectContaining({ mfaEnabled: true, mfaMethod: MfaMethod.EMAIL }),
      );
    });

    it('refuses if MFA is already enabled', async () => {
      user.findFirst.mockResolvedValue({ mfaEnabled: true, mfaMethod: MfaMethod.EMAIL });
      await expect(service.enableEmail('u1')).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('sendEmailCode', () => {
    it('stores only the hash, invalidates earlier codes and mails the code', async () => {
      user.findFirst.mockResolvedValue({
        email: 'a@b.c',
        mfaEnabled: true,
        mfaMethod: MfaMethod.EMAIL,
        profile: { firstName: 'Ada' },
      });

      await service.sendEmailCode('u1', MfaCodePurpose.LOGIN);

      expect(mfaCode.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'u1', purpose: 'LOGIN', usedAt: null } }),
      );
      const sentCode = email.sendLoginOtpEmail.mock.calls[0][1] as string;
      expect(sentCode).toMatch(/^\d{6}$/);
      expect(mfaCode.create.mock.calls[0][0].data.codeHash).toBe(hashToken(sentCode));
    });

    it('is a no-op for an authenticator-app user', async () => {
      user.findFirst.mockResolvedValue({
        email: 'a@b.c',
        mfaEnabled: true,
        mfaMethod: MfaMethod.TOTP,
        profile: null,
      });
      await service.sendEmailCode('u1', MfaCodePurpose.LOGIN);
      expect(mfaCode.create).not.toHaveBeenCalled();
      expect(email.sendLoginOtpEmail).not.toHaveBeenCalled();
    });
  });

  describe('verifyCode — email', () => {
    const future = () => new Date(Date.now() + 60_000);

    beforeEach(() => {
      user.findFirst.mockResolvedValue({
        mfaEnabled: true,
        mfaMethod: MfaMethod.EMAIL,
        mfaSecret: null,
      });
    });

    it('accepts the mailed code once and marks it used', async () => {
      mfaCode.findFirst.mockResolvedValue({
        id: 'c1',
        codeHash: hashToken('123456'),
        expiresAt: future(),
        attempts: 0,
      });

      mfaCode.updateMany.mockResolvedValue({ count: 1 });
      await expect(service.verifyCode('u1', '123456', MfaCodePurpose.LOGIN)).resolves.toBe(true);
      expect(mfaCode.updateMany).toHaveBeenLastCalledWith({
        where: { id: 'c1', usedAt: null },
        data: { usedAt: expect.any(Date) },
      });
    });

    it('looks the code up by purpose', async () => {
      mfaCode.findFirst.mockResolvedValue(null);
      await expect(service.verifyCode('u1', '123456', MfaCodePurpose.STEP_UP)).resolves.toBe(false);
      expect(mfaCode.findFirst.mock.calls[0][0].where).toEqual({
        userId: 'u1',
        purpose: 'STEP_UP',
        usedAt: null,
      });
    });

    it('rejects an expired code', async () => {
      mfaCode.findFirst.mockResolvedValue({
        id: 'c1',
        codeHash: hashToken('123456'),
        expiresAt: new Date(Date.now() - 1),
        attempts: 0,
      });
      await expect(service.verifyCode('u1', '123456', MfaCodePurpose.LOGIN)).resolves.toBe(false);
    });

    it('counts a wrong guess and burns the code on the last allowed attempt', async () => {
      mfaCode.findFirst.mockResolvedValue({
        id: 'c1',
        codeHash: hashToken('123456'),
        expiresAt: future(),
        attempts: 4,
      });
      mfaCode.updateMany.mockResolvedValue({ count: 1 });
      await expect(service.verifyCode('u1', '000000', MfaCodePurpose.LOGIN)).resolves.toBe(false);
      // Attempt spent atomically, then the code is burnt (budget exhausted).
      expect(mfaCode.updateMany.mock.calls[0][0]).toEqual({
        where: { id: 'c1', usedAt: null, attempts: { lt: 5 } },
        data: { attempts: { increment: 1 } },
      });
      expect(mfaCode.updateMany.mock.calls[1][0].data).toEqual({ usedAt: expect.any(Date) });
    });

    it('refuses any guess once the budget is spent, even a correct one', async () => {
      mfaCode.findFirst.mockResolvedValue({
        id: 'c1',
        codeHash: hashToken('123456'),
        expiresAt: future(),
        attempts: 5,
      });
      mfaCode.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValue({ count: 1 });
      await expect(service.verifyCode('u1', '123456', MfaCodePurpose.LOGIN)).resolves.toBe(false);
    });
  });

  describe('verifyCode — authenticator app replay protection', () => {
    afterEach(() => jest.useRealTimers());

    it('accepts a TOTP code once, then refuses the same window', async () => {
      jest.useFakeTimers({ now: new Date('2026-11-17T10:00:05Z'), doNotFake: ['nextTick'] });
      const secret = generateSecret();
      user.findFirst.mockResolvedValue({
        mfaEnabled: true,
        mfaMethod: MfaMethod.TOTP,
        mfaSecret: encryptMfaSecret(secret, KEY),
      });
      const code = generateSync({ secret });
      await expect(service.verifyCode('replay-u', code, MfaCodePurpose.LOGIN)).resolves.toBe(true);
      await expect(service.verifyCode('replay-u', code, MfaCodePurpose.STEP_UP)).resolves.toBe(
        false,
      );
      // The next window's code is fine.
      jest.setSystemTime(new Date('2026-11-17T10:00:35Z'));
      await expect(
        service.verifyCode('replay-u', generateSync({ secret }), MfaCodePurpose.LOGIN),
      ).resolves.toBe(true);
    });
  });

  describe('verifyCode — authenticator app', () => {
    it('checks the TOTP secret and never reads emailed codes', async () => {
      const secret = generateSecret();
      user.findFirst.mockResolvedValue({
        mfaEnabled: true,
        mfaMethod: MfaMethod.TOTP,
        mfaSecret: encryptMfaSecret(secret, KEY),
      });

      await expect(
        service.verifyCode('u1', generateSync({ secret }), MfaCodePurpose.LOGIN),
      ).resolves.toBe(true);
      await expect(service.verifyCode('u1', '000000', MfaCodePurpose.LOGIN)).resolves.toBe(false);
      expect(mfaCode.findFirst).not.toHaveBeenCalled();
    });

    it('uses email while an authenticator enrolment is still pending', async () => {
      user.findFirst.mockResolvedValue({
        mfaEnabled: true,
        mfaMethod: MfaMethod.EMAIL,
        mfaSecret: encryptMfaSecret(generateSecret(), KEY),
      });
      mfaCode.findFirst.mockResolvedValue(null);
      await service.verifyCode('u1', '123456', MfaCodePurpose.LOGIN);
      expect(mfaCode.findFirst).toHaveBeenCalled();
    });
  });

  describe('beginEnrollment', () => {
    it('stores a pending encrypted secret without changing the active method', async () => {
      user.findFirst.mockResolvedValue({
        email: 'ops@example.com',
        mfaEnabled: true,
        mfaMethod: MfaMethod.EMAIL,
      });

      const result = await service.beginEnrollment('u1');

      expect(result.secret).toMatch(/^[A-Z2-7]+$/); // base32
      expect(result.otpauthUrl).toContain('otpauth://totp/');
      const data = user.update.mock.calls[0][0].data;
      expect(Object.keys(data)).toEqual(['mfaSecret']);
      expect(data.mfaSecret).not.toContain(result.secret);
    });

    it('refuses when an authenticator app is already active', async () => {
      user.findFirst.mockResolvedValue({ email: 'x', mfaEnabled: true, mfaMethod: MfaMethod.TOTP });
      await expect(service.beginEnrollment('u1')).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('confirmEnrollment', () => {
    it('switches to TOTP on the first valid code', async () => {
      const secret = generateSecret();
      user.findFirst.mockResolvedValue({
        mfaSecret: encryptMfaSecret(secret, KEY),
        mfaEnabled: false,
        mfaMethod: MfaMethod.EMAIL,
      });

      await service.confirmEnrollment('u1', generateSync({ secret }));

      expect(user.update.mock.calls[0][0].data).toEqual(
        expect.objectContaining({ mfaEnabled: true, mfaMethod: MfaMethod.TOTP }),
      );
    });

    it('throws on an invalid code and changes nothing', async () => {
      user.findFirst.mockResolvedValue({
        mfaSecret: encryptMfaSecret(generateSecret(), KEY),
        mfaEnabled: false,
        mfaMethod: MfaMethod.EMAIL,
      });
      await expect(service.confirmEnrollment('u1', '000000')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(user.update).not.toHaveBeenCalled();
    });

    it('throws when no enrolment is pending', async () => {
      user.findFirst.mockResolvedValue({
        mfaSecret: null,
        mfaEnabled: false,
        mfaMethod: MfaMethod.EMAIL,
      });
      await expect(service.confirmEnrollment('u1', '123456')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe('switchToEmail', () => {
    it('drops the authenticator secret', async () => {
      user.findFirst.mockResolvedValue({ mfaEnabled: true, mfaMethod: MfaMethod.TOTP });
      await service.switchToEmail('u1');
      expect(user.update.mock.calls[0][0].data).toEqual(
        expect.objectContaining({ mfaMethod: MfaMethod.EMAIL, mfaSecret: null }),
      );
    });

    it('refuses when no authenticator is active', async () => {
      user.findFirst.mockResolvedValue({ mfaEnabled: true, mfaMethod: MfaMethod.EMAIL });
      await expect(service.switchToEmail('u1')).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('disable', () => {
    it('wipes the secret and resets the method', async () => {
      user.findFirst.mockResolvedValue({ mfaEnabled: true, mfaMethod: MfaMethod.TOTP });
      await service.disable('u1', 10);
      expect(user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            mfaSecret: null,
            mfaEnabled: false,
            mfaMethod: MfaMethod.EMAIL,
            mfaEnrolledAt: null,
          },
        }),
      );
    });

    it('refuses where policy forces MFA', async () => {
      requiredForPrivileged = true;
      user.findFirst.mockResolvedValue({ mfaEnabled: true, mfaMethod: MfaMethod.EMAIL });
      await expect(service.disable('u1', 100)).rejects.toBeInstanceOf(BadRequestException);
      expect(user.update).not.toHaveBeenCalled();
    });
  });
});
