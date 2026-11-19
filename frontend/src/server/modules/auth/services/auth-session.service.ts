import { Injectable } from '@/server/core/nest';
import { JwtService } from '@/server/core/jwt';
import { ConfigService } from '@/server/config';
import { AuditStatus, LoginMethod, MfaCodePurpose, MfaMethod } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '@/server/db/prisma';
import { LoggerService } from '@/server/logging/logger';
import { EventEmitter2 } from '@/server/core/events';
import { DomainEvent } from '@/server/common/events/domain-events';
import { UnauthorizedException } from '@/server/http/exceptions';
import { JwtPayload, RequestUser } from '@/server/common/authz/types';
import {
  DUMMY_BCRYPT_HASH,
  generateLinkToken,
  hashToken,
} from '@/server/modules/auth/utils/token.utils';
import { assertNotLocked } from '@/server/modules/auth/utils/lockout.utils';
import { t } from '@/server/i18n/translate';
import {
  AuthSupportService,
  RequestContext,
  TokenPair,
} from '@/server/modules/auth/services/auth-support.service';
import { MfaService } from '@/server/modules/auth/services/mfa.service';
import { PurposeTokenPayload, TokenPurpose } from '@/server/modules/auth/auth-token.constants';
import { AuditAction } from '@/server/modules/audit/audit-actions';

/** Result of the first login step: either a full session or an MFA challenge. */
export type LoginOutcome =
  | { kind: 'tokens'; user: RequestUser; pair: TokenPair }
  | { kind: 'mfa'; challengeToken: string; method: MfaMethod };

/**
 * Internal signal that a rotated refresh token was replayed (probable theft).
 * Thrown inside the rotation transaction and handled after it aborts, so the
 * account-wide revocation is committed rather than rolled back.
 */
class RefreshReuseError extends Error {
  constructor(readonly userId: string) {
    super('refresh-token-reuse');
  }
}

/**
 * Login, session issuance, refresh-token rotation and logout.
 */
@Injectable()
export class AuthSessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly logger: LoggerService,
    private readonly events: EventEmitter2,
    private readonly support: AuthSupportService,
    private readonly mfa: MfaService
  ) {}

  // ---------------------------------------------------------------------------
  // MFA-aware login orchestration
  // ---------------------------------------------------------------------------

  private readonly MFA_CHALLENGE_TTL = '5m';

  /**
   * First login step (after credentials/OTP were validated). If the user needs
   * MFA — they opted in, or policy forces it on their rank — returns a
   * short-lived challenge token instead of a session; otherwise issues tokens.
   * For the EMAIL method the code is mailed right away.
   */
  async beginLogin(user: RequestUser, ctx: RequestContext): Promise<LoginOutcome> {
    const flags = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { mfaEnabled: true, mfaMethod: true },
    });
    const { required, method } = this.mfa.resolveChallenge(
      flags ?? { mfaEnabled: false, mfaMethod: MfaMethod.EMAIL },
      user.rank
    );

    if (!required) {
      const pair = await this.issueTokensForLogin(user, ctx);
      return { kind: 'tokens', user, pair };
    }

    const challengeToken = this.jwtService.sign(
      { sub: user.id, purpose: TokenPurpose.MFA_CHALLENGE },
      { expiresIn: this.MFA_CHALLENGE_TTL }
    );
    if (method === MfaMethod.EMAIL) {
      await this.mfa.sendEmailCode(user.id, MfaCodePurpose.LOGIN);
    }
    return { kind: 'mfa', challengeToken, method };
  }

  /** Verify a challenge token and return the subject id, or throw. */
  private verifyChallenge(token: string): string {
    let payload: PurposeTokenPayload;
    try {
      payload = this.jwtService.verify<PurposeTokenPayload>(token);
    } catch {
      throw new UnauthorizedException(t('auth.mfa.challengeInvalid', 'MFA challenge expired'));
    }
    if (payload.purpose !== TokenPurpose.MFA_CHALLENGE || !payload.sub) {
      throw new UnauthorizedException(t('auth.mfa.challengeInvalid', 'MFA challenge expired'));
    }
    return payload.sub;
  }

  /** Mail a new sign-in code for a pending challenge (EMAIL method only). */
  async resendMfaLoginCode(challengeToken: string): Promise<void> {
    const userId = this.verifyChallenge(challengeToken);
    await this.mfa.sendEmailCode(userId, MfaCodePurpose.LOGIN);
  }

  /** Second login step: verify the emailed or TOTP code and issue the session. */
  async completeMfaLogin(
    challengeToken: string,
    code: string,
    ctx: RequestContext
  ): Promise<{ pair: TokenPair; user: RequestUser }> {
    const userId = this.verifyChallenge(challengeToken);
    // Second-factor guesses count toward the same per-account lockout as
    // passwords: a stolen password does not give unlimited code attempts.
    const lock = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { lockedUntil: true },
    });
    if (lock?.lockedUntil && lock.lockedUntil > new Date()) assertNotLocked(lock.lockedUntil);
    const ok = await this.mfa.verifyCode(userId, code, MfaCodePurpose.LOGIN);
    if (!ok) {
      await this.support.recordFailedLoginAttempt(userId);
      this.events.emit(DomainEvent.AUDIT_RECORD, {
        action: AuditAction.LOGIN_FAILED,
        actorUserId: userId,
        status: AuditStatus.FAILURE,
        metadata: { reason: 'bad_mfa_code' },
      });
      throw new UnauthorizedException(t('auth.mfa.invalidCode', 'Invalid authentication code'));
    }
    const user = await this.support.assembleRequestUser(userId);
    if (!user) {
      throw new UnauthorizedException(t('auth.session.accountInvalid', 'User no longer valid'));
    }
    const pair = await this.issueTokensForLogin(user, ctx);
    return { pair, user };
  }

  /**
   * Used by LocalStrategy on POST /auth/login. Returns the RequestUser on
   * success, or null on any failure.
   *
   * Enumeration parity: we always run bcrypt.compare (against a dummy hash when
   * the account doesn't exist) so timing doesn't disclose existence. Disabled
   * and unverified accounts also fail, but only AFTER the password matches — at
   * that point the email is known to be valid anyway.
   *
   * Lockout is checked BEFORE the password: a locked account gets the same
   * "locked" answer whatever was sent, so guessing can't continue through the
   * lock and a correct guess is never revealed by a different reply.
   */
  async validateForLogin(email: string, password: string): Promise<RequestUser | null> {
    const account = await this.support.findActiveAccountByEmail(email);

    if (account?.lockedUntil && account.lockedUntil > new Date()) {
      this.events.emit(DomainEvent.AUDIT_RECORD, {
        action: AuditAction.LOGIN_FAILED,
        actorUserId: account.id,
        actorEmail: account.email,
        status: AuditStatus.FAILURE,
        metadata: { reason: 'locked' },
      });
      assertNotLocked(account.lockedUntil);
    }

    const hash = account?.password ?? DUMMY_BCRYPT_HASH;
    const ok = await bcrypt.compare(password, hash);

    if (!account || !ok) {
      if (account) {
        await this.support.recordFailedLoginAttempt(account.id);
        this.events.emit(DomainEvent.AUDIT_RECORD, {
          action: AuditAction.LOGIN_FAILED,
          actorUserId: account.id,
          actorEmail: account.email,
          status: AuditStatus.FAILURE,
          metadata: { reason: 'bad_credentials' },
        });
      } else {
        this.events.emit(DomainEvent.AUDIT_RECORD, {
          action: AuditAction.LOGIN_FAILED,
          actorEmail: email,
          status: AuditStatus.FAILURE,
          metadata: { reason: 'unknown_email' },
        });
      }
      return null;
    }

    if (!account.isActive) {
      throw new UnauthorizedException(t('auth.login.accountDisabled', 'User is disabled'));
    }

    // A suspended organization blocks all of its members (see OrganizationsService.setStatus).
    if (account.tenantId) {
      const tenant = await this.prisma.tenant.findUnique({
        where: { id: account.tenantId },
        select: { isActive: true, deletedAt: true },
      });
      if (!tenant?.isActive || tenant.deletedAt) {
        throw new UnauthorizedException(
          t(
            'auth.login.organizationSuspended',
            'Your organization is suspended. Contact your administrator.'
          )
        );
      }
    }

    if (!account.isEmailVerified) {
      // Hard gate at login; clear, actionable error for the frontend.
      throw new UnauthorizedException(
        t('auth.login.emailNotVerified', 'Please verify your email before logging in')
      );
    }

    if (account.loginMethod === LoginMethod.OTP) {
      // The password matched, but this account only accepts OTP login.
      throw new UnauthorizedException(
        t(
          'auth.login.otpOnly',
          'This account uses one-time codes. Request a code at /auth/login/request-otp.'
        )
      );
    }

    // Lockout counters are NOT reset here: the second factor may still be
    // pending, and resetting on a correct password would hand out fresh code
    // guesses at every attempt. issueTokensForLogin resets them.
    return this.support.assembleRequestUser(account.id);
  }

  /**
   * Re-authenticate for a sensitive operation and mint a short-lived step-up
   * token (set as the `stepup` cookie by the controller). Verifies the password
   * and, when 2FA applies to the account, a fresh code — from the authenticator
   * app, or the one mailed by `sendStepUpCode`.
   */
  async issueStepUpToken(
    user: RequestUser,
    password: string,
    code?: string
  ): Promise<{ token: string; expiresAt: Date }> {
    const account = await this.prisma.user.findFirst({
      where: { id: user.id, deletedAt: null },
      select: { password: true, mfaEnabled: true, mfaMethod: true },
    });
    const hash = account?.password ?? DUMMY_BCRYPT_HASH;
    const ok = await bcrypt.compare(password, hash);
    if (!account || !ok) {
      throw new UnauthorizedException(t('auth.stepUp.invalid', 'Re-authentication failed'));
    }
    if (this.mfa.resolveChallenge(account, user.rank).required) {
      if (!code || !(await this.mfa.verifyCode(user.id, code, MfaCodePurpose.STEP_UP))) {
        throw new UnauthorizedException(
          t('auth.stepUp.mfaRequired', 'A valid authentication code is required')
        );
      }
    }

    const ttlMinutes = this.configService.get<number>('security.stepUpTtlMinutes', 10);
    const token = this.jwtService.sign(
      { sub: user.id, purpose: TokenPurpose.STEP_UP },
      { expiresIn: `${ttlMinutes}m` }
    );
    const expiresAt = new Date(Date.now() + ttlMinutes * 60_000);
    return { token, expiresAt };
  }

  /** Mail a step-up code to an EMAIL-method user (no-op for authenticator users). */
  async sendStepUpCode(userId: string): Promise<void> {
    await this.mfa.sendEmailCode(userId, MfaCodePurpose.STEP_UP);
  }

  /**
   * Used by JwtStrategy.validate. Loads the account + RBAC graph fresh on every
   * request so revoked grants take effect immediately.
   */
  async resolveAuthenticatedUser(payload: JwtPayload): Promise<RequestUser> {
    const user = await this.support.assembleRequestUser(payload.sub);
    if (!user) {
      throw new UnauthorizedException(t('auth.session.accountInvalid', 'User no longer valid'));
    }
    // A password change or reset ends every session at once, not 15 min later.
    const iat = (payload as { iat?: number }).iat;
    if (
      typeof iat === 'number' &&
      user.passwordChangedAt &&
      iat < Math.floor(user.passwordChangedAt.getTime() / 1000)
    ) {
      throw new UnauthorizedException(t('auth.session.accountInvalid', 'User no longer valid'));
    }
    return user;
  }

  /**
   * Called by the controller AFTER LocalAuthGuard populated request.user.
   * Issues an access token + refresh token and persists the refresh hash.
   */
  async issueTokensForLogin(user: RequestUser, ctx: RequestContext): Promise<TokenPair> {
    // Fully signed in (every factor checked): clear the lockout counters.
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date(), failedLoginAttempts: 0, lockedUntil: null, lockoutCount: 0 },
    });
    const pair = await this.support.issueTokens(user, ctx);
    this.logger.log(`Login: user ${user.id}`, 'AuthSessionService');
    this.events.emit(DomainEvent.AUDIT_RECORD, {
      action: AuditAction.LOGIN,
      actorUserId: user.id,
      actorEmail: user.email,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });
    return pair;
  }

  /**
   * Atomic refresh-token rotation. The whole flow runs inside one transaction
   * so a partial failure cannot revoke without re-issuing.
   *
   * Reuse detection: if a presented token was already revoked AND has a
   * replacement chain, treat it as theft and revoke every other active refresh
   * token for that account.
   */
  async refreshTokens(rawRefreshToken: string, ctx: RequestContext): Promise<TokenPair> {
    let payload: { sub: string; jti: string };
    try {
      payload = this.jwtService.verify(rawRefreshToken, {
        secret: this.configService.getOrThrow<string>('jwt.refreshSecret'),
      });
    } catch {
      throw new UnauthorizedException(t('auth.refreshToken.invalid', 'Invalid refresh token'));
    }

    // The DB stores sha256 of the opaque token carried in the JWT's `jti`, not
    // of the signed envelope — hash the jti to find the row.
    const tokenHash = hashToken(payload.jti);

    try {
      return await this.prisma.$transaction(async tx => {
        const record = await tx.refreshToken.findUnique({ where: { tokenHash } });

        if (!record) {
          throw new UnauthorizedException(t('auth.refreshToken.invalid', 'Invalid refresh token'));
        }

        const now = new Date();
        const isExpired = record.expiresAt <= now;
        const isRevoked = record.revokedAt !== null;

        if (isRevoked && record.replacedById) {
          // Reuse of a rotated token — likely theft. Signal so the revoke-all
          // runs OUTSIDE this transaction: throwing here rolls the tx back, so
          // revoking inside it would be undone and the theft response lost.
          throw new RefreshReuseError(record.userId);
        }

        if (isRevoked || isExpired || record.userId !== payload.sub) {
          throw new UnauthorizedException(t('auth.refreshToken.invalid', 'Invalid refresh token'));
        }

        const account = await tx.user.findFirst({
          where: { id: record.userId, deletedAt: null },
        });
        if (!account || !account.isActive) {
          throw new UnauthorizedException(
            t('auth.session.accountInactive', 'User no longer active')
          );
        }

        // Claim the token first, atomically: of two concurrent refreshes with
        // the same token only one gets a session (the other is refused, without
        // the revoke-all — two tabs of the same user can race legitimately).
        const claimed = await tx.refreshToken.updateMany({
          where: { id: record.id, revokedAt: null },
          data: { revokedAt: now },
        });
        if (claimed.count !== 1) {
          throw new UnauthorizedException(t('auth.refreshToken.invalid', 'Invalid refresh token'));
        }

        const user = await this.support.assembleRequestUser(account.id, tx);
        if (!user) {
          // Deactivated account or suspended organization: no new session.
          throw new UnauthorizedException(
            t('auth.session.accountInactive', 'User no longer active')
          );
        }
        const privileged = this.support.isPrivileged(user.rank);

        const newRaw = generateLinkToken();
        const newHash = hashToken(newRaw);
        const newExpiresAt = this.support.refreshExpiry(privileged);

        const inserted = await tx.refreshToken.create({
          data: {
            userId: account.id,
            tokenHash: newHash,
            expiresAt: newExpiresAt,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
          },
        });

        await tx.refreshToken.update({
          where: { id: record.id },
          data: { replacedById: inserted.id },
        });

        const accessToken = this.support.signAccessToken(user);
        const refreshToken = this.support.signRefreshToken(account.id, newRaw, privileged);

        return { accessToken, refreshToken, refreshExpiresAt: newExpiresAt };
      });
    } catch (err) {
      if (err instanceof RefreshReuseError) {
        // Committed outside the (rolled-back) transaction so the revocation sticks.
        await this.prisma.refreshToken.updateMany({
          where: { userId: err.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        this.logger.warn(
          `Refresh-token reuse detected for account ${err.userId}; all sessions revoked`,
          'AuthSessionService'
        );
        throw new UnauthorizedException(
          t('auth.refreshToken.revoked', 'Refresh token has been revoked')
        );
      }
      throw err;
    }
  }

  /**
   * Revoke the presented refresh token. Idempotent — unknown / already revoked
   * tokens silently succeed.
   */
  async logout(rawRefreshToken: string | undefined, actor?: RequestUser): Promise<void> {
    if (!rawRefreshToken) return;
    let jti: string | undefined;
    try {
      const payload = this.jwtService.verify<{ jti: string }>(rawRefreshToken, {
        secret: this.configService.getOrThrow<string>('jwt.refreshSecret'),
      });
      jti = payload.jti;
    } catch {
      jti = undefined;
    }
    if (jti) {
      const tokenHash = hashToken(jti);
      await this.prisma.refreshToken.updateMany({
        where: { tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    if (actor) {
      this.events.emit(DomainEvent.AUDIT_RECORD, {
        action: AuditAction.LOGOUT,
        actorUserId: actor.id,
        actorEmail: actor.email,
      });
    }
  }
}
