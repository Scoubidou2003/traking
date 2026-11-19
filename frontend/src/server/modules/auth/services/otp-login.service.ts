import { timingSafeEqual } from 'crypto';
import { Inject, Injectable } from '@/server/core/nest';
import { ConfigService } from '@/server/config';
import { AuditStatus, LoginMethod, OtpChannel } from '@prisma/client';
import { PrismaService } from '@/server/db/prisma';
import { EmailService } from '@/server/modules/email/email.service';
import { LoggerService } from '@/server/logging/logger';
import { EventEmitter2 } from '@/server/core/events';
import { DomainEvent } from '@/server/common/events/domain-events';
import { SMS_PROVIDER, type SmsProvider } from '@/server/modules/sms/sms.types';
import { UnauthorizedException } from '@/server/http/exceptions';
import { RequestUser } from '@/server/common/authz/types';
import { generateVerificationCode } from '@/server/modules/auth/utils/token.utils';
import { assertNotLocked } from '@/server/modules/auth/utils/lockout.utils';
import { t } from '@/server/i18n/translate';
import {
  AuthSupportService,
  RequestContext,
} from '@/server/modules/auth/services/auth-support.service';
import { AuditAction } from '@/server/modules/audit/audit-actions';

/**
 * One-time-code sign-in (email or SMS).
 */
@Injectable()
export class OtpLoginService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly logger: LoggerService,
    private readonly emailService: EmailService,
    private readonly events: EventEmitter2,
    @Inject(SMS_PROVIDER) private readonly smsProvider: SmsProvider,
    private readonly support: AuthSupportService
  ) {}

  /**
   * Public, silent endpoint. Always returns void regardless of outcome.
   * Refuses silently for accounts that aren't OTP-eligible so a PASSWORD-only
   * account can't be probed for OTP existence.
   */
  async requestLoginOtp(email: string, channel: OtpChannel, ctx: RequestContext): Promise<void> {
    const account = await this.prisma.user.findFirst({
      where: { email, deletedAt: null },
      include: { profile: true },
    });

    if (!account || !account.isActive || !account.isEmailVerified) return;
    if (account.lockedUntil && account.lockedUntil > new Date()) return;
    if (account.loginMethod === LoginMethod.PASSWORD) return;

    if (channel === OtpChannel.SMS && !account.profile?.phone) {
      this.logger.warn(
        `OTP requested via SMS for account without phone: ${account.id}`,
        'OtpLoginService'
      );
      return;
    }

    await this.prisma.loginOtp.updateMany({
      where: { userId: account.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    const codeLength = this.configService.get<number>('security.verificationCodeLength', 6);
    const ttlMinutes = this.configService.get<number>('security.loginOtpTtlMinutes', 5);
    const code = generateVerificationCode(codeLength);
    const expiresAt = new Date(Date.now() + ttlMinutes * 60_000);

    await this.prisma.loginOtp.create({
      data: {
        userId: account.id,
        code,
        channel,
        expiresAt,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      },
    });

    if (channel === OtpChannel.EMAIL) {
      const result = await this.emailService.sendLoginOtpEmail(
        account.email,
        code,
        ttlMinutes,
        account.profile?.firstName ?? undefined
      );
      if (!result.success) {
        this.logger.error(
          `Failed to send login OTP email to user ${account.id}`,
          undefined,
          'OtpLoginService'
        );
      }
    } else {
      try {
        await this.smsProvider.send({
          to: account.profile!.phone!,
          body: `Your sign-in code is ${code}. It expires in ${ttlMinutes} minutes.`,
        });
      } catch (e) {
        this.logger.error(
          `Failed to send login OTP via SMS to account ${account.id}`,
          e instanceof Error ? e.stack : undefined,
          'OtpLoginService'
        );
      }
    }
  }

  async verifyLoginOtp(email: string, code: string, ctx: RequestContext): Promise<RequestUser> {
    const account = await this.support.findActiveAccountByEmail(email);
    if (!account || !account.isActive || account.loginMethod === LoginMethod.PASSWORD) {
      this.events.emit(DomainEvent.AUDIT_RECORD, {
        action: AuditAction.LOGIN_FAILED,
        actorEmail: email,
        status: AuditStatus.FAILURE,
        metadata: { method: 'OTP', reason: 'no_eligible_account' },
      });
      throw new UnauthorizedException(
        t('auth.loginOtp.invalidOrExpired', 'Invalid or expired code')
      );
    }
    assertNotLocked(account.lockedUntil);

    const otp = await this.prisma.loginOtp.findFirst({
      where: { userId: account.id, usedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!otp || otp.expiresAt <= new Date()) {
      this.events.emit(DomainEvent.AUDIT_RECORD, {
        action: AuditAction.LOGIN_FAILED,
        actorUserId: account.id,
        actorEmail: account.email,
        status: AuditStatus.FAILURE,
        metadata: { method: 'OTP', reason: 'no_active_code' },
      });
      throw new UnauthorizedException(
        t('auth.loginOtp.invalidOrExpired', 'Invalid or expired code')
      );
    }

    // Spend one attempt atomically BEFORE comparing: parallel guesses cannot all
    // read "0 attempts so far" and each get a free try.
    const spent = await this.prisma.loginOtp.updateMany({
      where: { id: otp.id, usedAt: null, attempts: { lt: 5 } },
      data: { attempts: { increment: 1 } },
    });
    if (spent.count !== 1) {
      await this.prisma.loginOtp.updateMany({
        where: { id: otp.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      throw new UnauthorizedException(
        t('auth.loginOtp.tooManyAttempts', 'Too many attempts; request a new code')
      );
    }

    if (!sameSecret(otp.code, code)) {
      await this.support.recordFailedLoginAttempt(account.id);
      throw new UnauthorizedException(
        t('auth.loginOtp.invalidOrExpired', 'Invalid or expired code')
      );
    }

    // The lockout counters are reset once the whole sign-in succeeds (2FA
    // included) — see AuthSessionService.issueTokensForLogin.
    // Single use, even under concurrency.
    const consumed = await this.prisma.loginOtp.updateMany({
      where: { id: otp.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (consumed.count !== 1) {
      throw new UnauthorizedException(
        t('auth.loginOtp.invalidOrExpired', 'Invalid or expired code')
      );
    }

    void ctx;
    return (await this.support.assembleRequestUser(account.id))!;
  }
}

/** Constant-time comparison of two short secrets (codes). */
function sameSecret(expected: string, given: string): boolean {
  const a = Buffer.from(expected ?? '');
  const b = Buffer.from((given ?? '').trim());
  return a.length === b.length && timingSafeEqual(a, b);
}
