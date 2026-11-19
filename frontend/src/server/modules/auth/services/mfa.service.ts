import { timingSafeEqual } from 'crypto';
import { kv } from '@/server/core/kv';
import { Injectable } from '@/server/core/nest';
import { ConfigService } from '@/server/config';
import { MfaCodePurpose, MfaMethod } from '@prisma/client';
import { generateSecret, generateURI, verifySync } from 'otplib';
import { PrismaService } from '@/server/db/prisma';
import { EmailService } from '@/server/modules/email/email.service';
import { LoggerService } from '@/server/logging/logger';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@/server/http/exceptions';
import { decryptMfaSecret, encryptMfaSecret } from '@/server/common/crypto/mfa-crypto.util';
import { STAFF_RANK } from '@/server/common/authz/roles';
import { t } from '@/server/i18n/translate';
import { generateVerificationCode, hashToken } from '@/server/modules/auth/utils/token.utils';

const ISSUER = 'NestJS Starter';

/**
 * Clock-drift tolerance for TOTP verification, in seconds. One 30s step either
 * side — otplib v13 expresses this in seconds (`epochTolerance`) where v12 used
 * whole steps (`window: 1`). Kept minimal to limit the code-replay window.
 */
const DRIFT_TOLERANCE_SECONDS = 30;

/** Emailed codes are 6 digits so they fit the same DTOs as TOTP codes. */
const EMAIL_CODE_LENGTH = 6;

/** Wrong guesses allowed on one emailed code before it is burned. */
const EMAIL_CODE_MAX_ATTEMPTS = 5;

export interface MfaEnrollment {
  /** Base32 secret — shown once so the user can enter it manually. */
  secret: string;
  /** otpauth:// URI the frontend renders as a QR code. */
  otpauthUrl: string;
}

export interface MfaStatus {
  /** The user opted in. A forced user can be `false` here and still be challenged. */
  enabled: boolean;
  /** Method used when a code is asked for. EMAIL unless an authenticator is confirmed. */
  method: MfaMethod;
  /** Policy forces 2FA on this account, so it cannot be turned off. */
  required: boolean;
}

interface MfaFlags {
  mfaEnabled: boolean;
  mfaMethod: MfaMethod;
}

/**
 * 2FA lifecycle for both methods.
 *
 * - Off by default. Any user may opt in; privileged roles are forced only when
 *   `security.mfaRequiredForPrivileged` is set.
 * - EMAIL is the default method: a 6-digit code is mailed when one is needed.
 *   Only its sha256 is stored, and it is bound to a purpose (login / step-up).
 * - TOTP (authenticator app) is an opt-in upgrade. The secret is AES-256-GCM
 *   encrypted at rest and stays "pending" — stored while the method is still
 *   EMAIL — until the first valid code confirms it.
 */
/** Remembers an accepted time step for a few windows (codes are valid ±1 step). */
const TOTP_STEP_TTL_MS = 10 * 60_000;
const ACCEPT_NEWER_STEP = `
local last = tonumber(redis.call('GET', KEYS[1]) or '-1')
if tonumber(ARGV[1]) <= last then return 0 end
redis.call('SET', KEYS[1], ARGV[1], 'PX', ARGV[2])
return 1`;

/** Atomically records `step` as the user's last accepted TOTP step if it is newer. */
async function acceptNewerTotpStep(userId: string, step: number): Promise<boolean> {
  const key = `totp-step:${userId}`;
  const accepted = await kv().eval<number>(
    ACCEPT_NEWER_STEP,
    [key],
    [step, TOTP_STEP_TTL_MS],
    async () => {
      const last = (await kv().get<number>(key)) ?? -1;
      if (step <= last) return 0;
      await kv().set(key, step, TOTP_STEP_TTL_MS);
      return 1;
    }
  );
  return accepted === 1;
}

@Injectable()
export class MfaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly logger: LoggerService,
    private readonly emailService: EmailService
  ) {}

  private key(): string {
    return this.config.getOrThrow<string>('security.mfaEncryptionKey');
  }

  /** Privileged roles are forced into 2FA only when the policy flag is on. */
  isMfaRequiredForRank(rank: number): boolean {
    return (
      this.config.get<boolean>('security.mfaRequiredForPrivileged', false) && rank >= STAFF_RANK
    );
  }

  /** Whether a second factor must be presented, and with which method. */
  resolveChallenge(flags: MfaFlags, rank: number): { required: boolean; method: MfaMethod } {
    const required = flags.mfaEnabled || this.isMfaRequiredForRank(rank);
    return { required, method: this.effectiveMethod(flags) };
  }

  /**
   * A forced user who never opted in has no confirmed authenticator, so they
   * fall back to email — the method that needs no enrolment.
   */
  private effectiveMethod(flags: MfaFlags): MfaMethod {
    return flags.mfaEnabled ? flags.mfaMethod : MfaMethod.EMAIL;
  }

  async getStatus(userId: string, rank: number): Promise<MfaStatus> {
    const user = await this.findFlags(userId);
    return {
      enabled: user.mfaEnabled,
      method: this.effectiveMethod(user),
      required: this.isMfaRequiredForRank(rank),
    };
  }

  // ---------------------------------------------------------------------------
  // Verification (both methods)
  // ---------------------------------------------------------------------------

  /**
   * Verify a code with the user's current method. `purpose` scopes emailed
   * codes, so one mailed for sign-in cannot unlock a step-up. Returns true iff
   * the code matched.
   */
  async verifyCode(userId: string, code: string, purpose: MfaCodePurpose): Promise<boolean> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { mfaEnabled: true, mfaMethod: true, mfaSecret: true },
    });
    if (!user) throw new NotFoundException(t('auth.mfa.userNotFound', 'User not found'));

    if (this.effectiveMethod(user) === MfaMethod.TOTP) {
      return this.checkTotp(userId, code, user.mfaSecret);
    }
    return this.consumeEmailCode(userId, code, purpose);
  }

  /**
   * Mail a fresh code for `purpose`, invalidating any earlier unused one. A
   * no-op for TOTP users — their authenticator already has the code.
   */
  async sendEmailCode(userId: string, purpose: MfaCodePurpose): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: {
        email: true,
        mfaEnabled: true,
        mfaMethod: true,
        profile: { select: { firstName: true } },
      },
    });
    if (!user || this.effectiveMethod(user) !== MfaMethod.EMAIL) return;

    const ttlMinutes = this.config.get<number>('security.mfaEmailCodeTtlMinutes', 10);
    const code = generateVerificationCode(EMAIL_CODE_LENGTH);
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.mfaCode.updateMany({
        where: { userId, purpose, usedAt: null },
        data: { usedAt: now },
      }),
      this.prisma.mfaCode.create({
        data: {
          userId,
          purpose,
          codeHash: hashToken(code),
          expiresAt: new Date(now.getTime() + ttlMinutes * 60_000),
        },
      }),
    ]);

    const result = await this.emailService.sendLoginOtpEmail(
      user.email,
      code,
      ttlMinutes,
      user.profile?.firstName ?? undefined
    );
    if (!result.success) {
      this.logger.error(`Failed to send MFA code email to user ${userId}`, undefined, 'MfaService');
    }
  }

  private async consumeEmailCode(
    userId: string,
    code: string,
    purpose: MfaCodePurpose
  ): Promise<boolean> {
    const pending = await this.prisma.mfaCode.findFirst({
      where: { userId, purpose, usedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!pending || pending.expiresAt <= new Date()) return false;

    // Spend one attempt atomically before comparing (no parallel free guesses).
    const spent = await this.prisma.mfaCode.updateMany({
      where: { id: pending.id, usedAt: null, attempts: { lt: EMAIL_CODE_MAX_ATTEMPTS } },
      data: { attempts: { increment: 1 } },
    });
    if (spent.count !== 1) {
      await this.prisma.mfaCode.updateMany({
        where: { id: pending.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      return false;
    }

    const expected = Buffer.from(pending.codeHash);
    const given = Buffer.from(hashToken((code ?? '').trim()));
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
      if (pending.attempts + 1 >= EMAIL_CODE_MAX_ATTEMPTS) {
        // Budget spent: burn the code, a new one must be sent.
        await this.prisma.mfaCode.updateMany({
          where: { id: pending.id, usedAt: null },
          data: { usedAt: new Date() },
        });
      }
      return false;
    }

    // Single use, even under concurrency.
    const consumed = await this.prisma.mfaCode.updateMany({
      where: { id: pending.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    return consumed.count === 1;
  }

  private async checkTotp(
    userId: string,
    code: string,
    encrypted: string | null,
    opts: { consume?: boolean } = {}
  ): Promise<boolean> {
    if (!encrypted) {
      throw new BadRequestException(
        t('auth.mfa.notEnrolled', 'MFA is not set up for this account')
      );
    }
    let secret: string;
    try {
      secret = decryptMfaSecret(encrypted, this.key());
    } catch {
      // Wrong/rotated key or corrupted ciphertext — never a silent pass.
      this.logger.error(`Failed to decrypt MFA secret for user ${userId}`, undefined, 'MfaService');
      throw new UnauthorizedException(t('auth.mfa.verifyFailed', 'Could not verify the code'));
    }
    // Anti-replay: an authenticator code is accepted once. A later attempt must
    // carry a code from a newer 30-s window. Shared by every server instance
    // (server/core/kv) and checked atomically, so a replay cannot slip through
    // on another instance.
    const step = this.matchStep(code, secret);
    if (step === null) return false;
    if (opts.consume === false) return true;
    return acceptNewerTotpStep(userId, step);
  }

  // ---------------------------------------------------------------------------
  // Self-service management
  // ---------------------------------------------------------------------------

  /** Opt in with the default method. The address is already verified at sign-up. */
  async enableEmail(userId: string): Promise<void> {
    const user = await this.findFlags(userId);
    if (user.mfaEnabled) {
      throw new ConflictException(
        t('auth.mfa.alreadyEnabled', 'Two-factor authentication is already enabled')
      );
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        mfaEnabled: true,
        mfaMethod: MfaMethod.EMAIL,
        mfaSecret: null,
        mfaEnrolledAt: new Date(),
      },
    });
  }

  /**
   * Begin (or restart) authenticator-app enrolment. Allowed with MFA off or on
   * EMAIL; the current method keeps working until the new secret is confirmed.
   */
  async beginEnrollment(userId: string): Promise<MfaEnrollment> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { email: true, mfaEnabled: true, mfaMethod: true },
    });
    if (!user) throw new NotFoundException(t('auth.mfa.userNotFound', 'User not found'));
    if (user.mfaEnabled && user.mfaMethod === MfaMethod.TOTP) {
      throw new ConflictException(
        t('auth.mfa.totpAlreadyEnabled', 'An authenticator app is already set up')
      );
    }

    const secret = generateSecret();
    const otpauthUrl = generateURI({ issuer: ISSUER, label: user.email, secret });
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaSecret: encryptMfaSecret(secret, this.key()) },
    });
    return { secret, otpauthUrl };
  }

  /** Confirm the pending authenticator with its first code and switch to TOTP. */
  async confirmEnrollment(userId: string, code: string): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { mfaSecret: true, mfaEnabled: true, mfaMethod: true },
    });
    if (!user) throw new NotFoundException(t('auth.mfa.userNotFound', 'User not found'));
    if (user.mfaEnabled && user.mfaMethod === MfaMethod.TOTP) {
      throw new ConflictException(
        t('auth.mfa.totpAlreadyEnabled', 'An authenticator app is already set up')
      );
    }
    // Enrolment proves the app is set up; it is not a sign-in, so it does not
    // consume the time window (anti-replay applies to logins and step-ups).
    if (!(await this.checkTotp(userId, code, user.mfaSecret, { consume: false }))) {
      throw new BadRequestException(t('auth.mfa.invalidCode', 'Invalid authentication code'));
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaEnabled: true, mfaMethod: MfaMethod.TOTP, mfaEnrolledAt: new Date() },
    });
  }

  /** Drop the authenticator app and go back to emailed codes. */
  async switchToEmail(userId: string): Promise<void> {
    const user = await this.findFlags(userId);
    if (!user.mfaEnabled || user.mfaMethod !== MfaMethod.TOTP) {
      throw new BadRequestException(
        t('auth.mfa.totpNotEnabled', 'No authenticator app is set up on this account')
      );
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaMethod: MfaMethod.EMAIL, mfaSecret: null, mfaEnrolledAt: new Date() },
    });
  }

  /** Turn 2FA off and wipe the stored secret. Refused where policy forces it. */
  async disable(userId: string, rank: number): Promise<void> {
    await this.findFlags(userId);
    if (this.isMfaRequiredForRank(rank)) {
      throw new BadRequestException(
        t(
          'auth.mfa.requiredCannotDisable',
          'Two-factor authentication is mandatory for this account and cannot be disabled'
        )
      );
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        mfaSecret: null,
        mfaEnabled: false,
        mfaMethod: MfaMethod.EMAIL,
        mfaEnrolledAt: null,
      },
    });
  }

  private async findFlags(userId: string): Promise<MfaFlags> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { mfaEnabled: true, mfaMethod: true },
    });
    if (!user) throw new NotFoundException(t('auth.mfa.userNotFound', 'User not found'));
    return user;
  }

  /** The 30-s time step the code belongs to, or null when it does not match. */
  private matchStep(code: string, secret: string): number | null {
    const normalized = (code ?? '').replace(/\s+/g, '');
    if (!/^\d{6}$/.test(normalized)) return null;
    try {
      const r = verifySync({ secret, token: normalized, epochTolerance: DRIFT_TOLERANCE_SECONDS });
      if (!r.valid) return null;
      const timeStep = (r as { timeStep?: number }).timeStep;
      return typeof timeStep === 'number' ? timeStep : Math.floor(Date.now() / 30_000);
    } catch {
      return null;
    }
  }
}
