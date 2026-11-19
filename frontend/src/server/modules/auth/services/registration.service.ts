import { Injectable } from '@/server/core/nest';
import { ConfigService } from '@/server/config';
import { UserType } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '@/server/db/prisma';
import { EmailService } from '@/server/modules/email/email.service';
import { LoggerService } from '@/server/logging/logger';
import { EventEmitter2 } from '@/server/core/events';
import { DomainEvent } from '@/server/common/events/domain-events';
import { BadRequestException, ConflictException } from '@/server/http/exceptions';
import {
  generateLinkToken,
  generateVerificationCode,
  hashToken,
} from '@/server/modules/auth/utils/token.utils';
import { t } from '@/server/i18n/translate';
import { RegisterDto } from '@/server/modules/auth/dto/register.dto';
import {
  AuthSupportService,
  RequestContext,
} from '@/server/modules/auth/services/auth-support.service';
import { AuditAction } from '@/server/modules/audit/audit-actions';
import { maskEmail } from '@/server/logging/redact';

/**
 * Public registration and email verification.
 */
@Injectable()
export class RegistrationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly logger: LoggerService,
    private readonly emailService: EmailService,
    private readonly events: EventEmitter2,
    private readonly support: AuthSupportService
  ) {}

  /**
   * Public registration. Creates a USER account with isEmailVerified=false.
   * Does NOT issue tokens — the user must verify their email and then log in.
   */
  async register(dto: RegisterDto, ctx: RequestContext): Promise<{ id: string; email: string }> {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) {
      throw new ConflictException(
        t('auth.register.emailExists', 'An account with this email already exists')
      );
    }

    const passwordHash = await bcrypt.hash(dto.password, this.support.bcryptRounds());

    // Public sign-up creates a HexaTrace customer (individual sender/recipient).
    const userRole = await this.prisma.role.findUniqueOrThrow({ where: { name: 'CUSTOMER' } });

    const account = await this.prisma.$transaction(async tx => {
      const a = await tx.user.create({
        data: {
          email: dto.email,
          password: passwordHash,
          type: UserType.MEMBER,
          isEmailVerified: false,
        },
      });
      await tx.profile.create({
        data: { userId: a.id, firstName: dto.firstName, lastName: dto.lastName },
      });
      await tx.userRole.create({ data: { userId: a.id, roleId: userRole.id } });
      return a;
    });

    await this.issueAndSendEmailVerification(account.id, account.email, dto.firstName);
    this.logger.log(`Registration: user ${account.id}`, 'RegistrationService');
    this.events.emit(DomainEvent.AUDIT_RECORD, {
      action: AuditAction.ACCOUNT_CREATED,
      actorUserId: account.id,
      actorEmail: account.email,
      resource: 'account',
      resourceId: account.id,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      metadata: { type: 'MEMBER', source: 'self-registration' },
    });

    return { id: account.id, email: account.email };
  }

  async verifyEmailByCode(email: string, code: string): Promise<void> {
    const account = await this.support.findActiveAccountByEmail(email);
    if (!account) {
      // Generic — protects email enumeration on this endpoint.
      throw new BadRequestException(
        t('auth.emailVerification.invalid', 'Invalid or expired verification')
      );
    }
    if (account.isEmailVerified) return;

    const verification = await this.prisma.emailVerification.findFirst({
      where: { userId: account.id, usedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!verification || verification.expiresAt <= new Date()) {
      throw new BadRequestException(
        t('auth.emailVerification.invalid', 'Invalid or expired verification')
      );
    }

    if (verification.attempts >= 5) {
      throw new BadRequestException(
        t('auth.emailVerification.tooManyAttempts', 'Too many attempts; request a new code')
      );
    }

    if (verification.code !== code) {
      await this.prisma.emailVerification.update({
        where: { id: verification.id },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException(
        t('auth.emailVerification.invalid', 'Invalid or expired verification')
      );
    }

    await this.markVerified(account.id, verification.id);
  }

  async verifyEmailByLink(token: string): Promise<void> {
    const tokenHash = hashToken(token);
    const verification = await this.prisma.emailVerification.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (
      !verification ||
      verification.usedAt ||
      verification.expiresAt <= new Date() ||
      verification.user.deletedAt
    ) {
      throw new BadRequestException(
        t('auth.emailVerification.invalidLink', 'Invalid or expired verification link')
      );
    }
    if (verification.user.isEmailVerified) return;
    await this.markVerified(verification.userId, verification.id);
  }

  /**
   * Always returns silently — even when the email is unknown — to avoid
   * enumeration. Throttling on the route blunts mass-resend attacks.
   */
  async resendVerification(email: string): Promise<void> {
    const account = await this.support.findActiveAccountByEmail(email);
    if (!account || account.isEmailVerified) return;
    const profile = await this.prisma.profile.findUnique({ where: { userId: account.id } });
    await this.issueAndSendEmailVerification(account.id, account.email, profile?.firstName);
  }

  // -------------------------------------------------------------------------

  private async issueAndSendEmailVerification(
    userId: string,
    email: string,
    firstName: string | undefined | null
  ): Promise<void> {
    const codeLength = this.configService.get<number>('security.verificationCodeLength', 6);
    const ttl = this.configService.get<number>('security.emailVerificationTtlMinutes', 15);

    // Mark prior outstanding verifications as used
    await this.prisma.emailVerification.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: new Date() },
    });

    const code = generateVerificationCode(codeLength);
    const rawToken = generateLinkToken();
    const expiresAt = new Date(Date.now() + ttl * 60_000);

    await this.prisma.emailVerification.create({
      data: { userId, code, tokenHash: hashToken(rawToken), expiresAt },
    });

    const verificationLink = `${this.support.frontendUrl()}/verify-email?token=${rawToken}`;

    // Development convenience only: without a mail server the code would be
    // unreachable. Never in staging/production (codes are secrets).
    if (this.configService.get<string>('app.appEnv', 'production') === 'development') {
      this.logger.warn(
        `[DEV ONLY] Email verification code for ${maskEmail(email)}: ${code}`,
        'RegistrationService'
      );
    }

    // Not awaited: a slow or unreachable mail provider must never block (or
    // fail) the sign-up. The user can ask for a new code at any time.
    void this.emailService
      .sendEmailVerification(email, code, firstName ?? undefined, verificationLink)
      .then(result => {
        if (!result.success) {
          this.logger.error(
            `Failed to send verification email to ${maskEmail(email)}`,
            undefined,
            'RegistrationService'
          );
        }
      })
      .catch((err: unknown) =>
        this.logger.error(
          `Failed to send verification email to ${maskEmail(email)}: ${(err as Error).message}`,
          undefined,
          'RegistrationService'
        )
      );
  }

  private async markVerified(userId: string, verificationId: string): Promise<void> {
    const now = new Date();
    const account = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    await this.prisma.$transaction([
      this.prisma.emailVerification.update({
        where: { id: verificationId },
        data: { usedAt: now },
      }),
      this.prisma.user.update({
        where: { id: userId },
        data: { isEmailVerified: true, emailVerifiedAt: now },
      }),
    ]);
    this.events.emit(DomainEvent.AUDIT_RECORD, {
      action: AuditAction.EMAIL_VERIFIED,
      actorUserId: userId,
      actorEmail: account?.email,
      resource: 'account',
      resourceId: userId,
    });
  }
}
