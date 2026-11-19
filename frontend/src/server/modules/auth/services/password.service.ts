import { Injectable } from '@/server/core/nest';

import * as bcrypt from 'bcryptjs';
import { ConfigService } from '@/server/config';
import { PrismaService } from '@/server/db/prisma';
import { EmailService } from '@/server/modules/email/email.service';
import { LoggerService } from '@/server/logging/logger';
import { EventEmitter2 } from '@/server/core/events';
import { DomainEvent } from '@/server/common/events/domain-events';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@/server/http/exceptions';
import { generateLinkToken, hashToken } from '@/server/modules/auth/utils/token.utils';
import { t } from '@/server/i18n/translate';
import { AuthSupportService } from '@/server/modules/auth/services/auth-support.service';
import { isBaseAdminEmail } from '@/server/common/constants/default-admins';
import { AuditAction } from '@/server/modules/audit/audit-actions';

/**
 * Password reset (forgot flow) and authenticated password change.
 */
@Injectable()
export class PasswordService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly logger: LoggerService,
    private readonly emailService: EmailService,
    private readonly events: EventEmitter2,
    private readonly support: AuthSupportService
  ) {}

  async requestPasswordReset(email: string): Promise<void> {
    const account = await this.support.findActiveAccountByEmail(email);
    if (!account || !account.isActive) return; // silent — no enumeration

    // Invalidate prior outstanding resets
    await this.prisma.passwordReset.updateMany({
      where: { userId: account.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    const raw = generateLinkToken();
    const ttl = this.configService.get<number>('security.passwordResetTtlMinutes', 60);
    const expiresAt = new Date(Date.now() + ttl * 60_000);

    await this.prisma.passwordReset.create({
      data: { userId: account.id, tokenHash: hashToken(raw), expiresAt },
    });

    this.events.emit(DomainEvent.AUDIT_RECORD, {
      action: AuditAction.PASSWORD_RESET_REQUESTED,
      actorUserId: account.id,
      actorEmail: account.email,
    });

    const profile = await this.prisma.profile.findUnique({ where: { userId: account.id } });

    const result = await this.emailService.sendPasswordResetEmail(
      account.email,
      raw,
      profile?.firstName ?? undefined
    );
    if (!result.success) {
      this.logger.error(
        `Failed to send reset email to user ${account.id}`,
        undefined,
        'PasswordService'
      );
    }
  }

  async resetPassword(rawToken: string, newPassword: string): Promise<void> {
    const tokenHash = hashToken(rawToken);
    const reset = await this.prisma.passwordReset.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (
      !reset ||
      reset.usedAt ||
      reset.expiresAt <= new Date() ||
      reset.user.deletedAt ||
      !reset.user.isActive
    ) {
      throw new BadRequestException(
        t('auth.passwordReset.invalidToken', 'Invalid or expired reset token')
      );
    }

    const hash = await bcrypt.hash(newPassword, this.support.bcryptRounds());
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: reset.userId },
        data: { password: hash, passwordChangedAt: now, mustChangePassword: false },
      }),
      this.prisma.passwordReset.update({
        where: { id: reset.id },
        data: { usedAt: now },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: reset.userId, revokedAt: null },
        data: { revokedAt: now },
      }),
    ]);

    this.events.emit(DomainEvent.AUDIT_RECORD, {
      action: AuditAction.PASSWORD_RESET_COMPLETED,
      actorUserId: reset.userId,
      actorEmail: reset.user.email,
    });
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string
  ): Promise<void> {
    await this.applyPasswordChange(userId, currentPassword, newPassword, false);
  }

  /**
   * First-login credential change. Rotates the password and, when `newEmail`
   * is supplied AND the account still carries a base seed email, personalises
   * the email in the same transaction. Returns whether the email changed.
   */
  async changeInitialPassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    newEmail?: string
  ): Promise<{ emailChanged: boolean }> {
    return this.applyPasswordChange(userId, currentPassword, newPassword, true, newEmail);
  }

  // -------------------------------------------------------------------------

  private async applyPasswordChange(
    userId: string,
    currentPassword: string,
    newPassword: string,
    initial: boolean,
    newEmail?: string
  ): Promise<{ emailChanged: boolean }> {
    const account = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!account || account.deletedAt) {
      throw new NotFoundException(t('auth.user.notFound', 'User not found'));
    }
    if (initial && !account.mustChangePassword) {
      throw new BadRequestException(
        t(
          'auth.password.noInitialPending',
          'No initial-password change is pending for this account'
        )
      );
    }
    const ok = await bcrypt.compare(currentPassword, account.password);
    if (!ok) {
      throw new UnauthorizedException(
        t('auth.password.currentIncorrect', 'Current password is incorrect')
      );
    }
    if (currentPassword === newPassword) {
      throw new BadRequestException(
        t('auth.password.sameAsOld', 'New password must be different from the current one')
      );
    }

    // Optional first-login email personalisation. Only offered while the
    // account still carries one of the base seed emails.
    const nextEmail = await this.resolveInitialEmailChange(
      initial,
      account.email,
      userId,
      newEmail
    );

    const hash = await bcrypt.hash(newPassword, this.support.bcryptRounds());
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: {
          password: hash,
          passwordChangedAt: now,
          mustChangePassword: false,
          ...(nextEmail ? { email: nextEmail } : {}),
        },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      }),
    ]);
    this.events.emit(DomainEvent.AUDIT_RECORD, {
      action: AuditAction.PASSWORD_CHANGED,
      actorUserId: userId,
      actorEmail: nextEmail ?? account.email,
      metadata: { initial },
    });
    if (nextEmail) {
      this.events.emit(DomainEvent.AUDIT_RECORD, {
        action: AuditAction.ACCOUNT_UPDATED,
        actorUserId: userId,
        actorEmail: nextEmail,
        metadata: { initialEmailChange: true, previousEmail: account.email },
      });
    }

    return { emailChanged: Boolean(nextEmail) };
  }

  /**
   * Validate and normalise a requested first-login email change. Returns the
   * new email to persist, or `undefined` when nothing should change (no request,
   * or the requested value equals the current email).
   */
  private async resolveInitialEmailChange(
    initial: boolean,
    currentEmail: string,
    userId: string,
    newEmail?: string
  ): Promise<string | undefined> {
    if (!initial || !newEmail) return undefined;

    const normalized = newEmail.trim();
    if (normalized.toLowerCase() === currentEmail.toLowerCase()) return undefined;

    if (!isBaseAdminEmail(currentEmail)) {
      throw new BadRequestException(
        t(
          'auth.email.changeNotAllowed',
          'Email can only be changed on first login while it is still the default seed email'
        )
      );
    }

    const taken = await this.prisma.user.findFirst({
      where: { email: normalized, NOT: { id: userId } },
      select: { id: true },
    });
    if (taken) {
      throw new ConflictException(t('auth.email.alreadyInUse', 'This email is already in use'));
    }

    return normalized;
  }
}
