import { CONTROL_PLANE_PERMISSIONS } from '../../../common/authz/roles';
import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { DurationSpec } from '../../../config/configuration';
import { User, Prisma, UserType } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { LoggerService } from '../../../common/logging/logger.service';
import { JwtPayload, RequestUser } from '../../../common/authz/types';
import { STAFF_RANK } from '../../../common/authz/roles';
import { generateLinkToken, hashToken } from '../utils/token.utils';
import { lockoutDurationMinutes } from '../utils/lockout.utils';
import { RbacCacheService } from './rbac-cache.service';

export interface RequestContext {
  ipAddress?: string;
  userAgent?: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

/**
 * Shared internals for the auth sub-services (session / otp / registration /
 * password). Centralises the RBAC-graph assembly, token issuance/signing, the
 * failed-login lockout, and the small config lookups that were previously
 * duplicated across the monolithic AuthService.
 */
@Injectable()
export class AuthSupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly logger: LoggerService,
    private readonly rbacCache: RbacCacheService,
  ) {}

  // --- Small shared config lookups (F8: de-duplicated) ---------------------

  frontendUrl(): string {
    return this.configService.get<string>('app.frontendUrl', 'http://localhost:3000');
  }

  bcryptRounds(): number {
    return this.configService.get<number>('security.bcryptRounds', 12);
  }

  /** The single query for "an active (non-deleted) account by email". */
  findActiveAccountByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findFirst({ where: { email, deletedAt: null } });
  }

  // --- RBAC graph ----------------------------------------------------------

  /**
   * Build the flat RequestUser (roles[] + permissions[]) from the account's
   * role→permission graph. Re-resolved on every request so revocation is
   * immediate. Returns null for a missing, deleted or inactive account.
   */
  async assembleRequestUser(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<RequestUser | null> {
    // Serve from cache only outside a transaction (the refresh path wants a
    // fresh read). No-op when the cache is disabled (default).
    if (!tx) {
      const cached = this.rbacCache.get(userId);
      if (cached) return cached;
    }

    const client = tx ?? this.prisma;
    const account = await client.user.findFirst({
      where: { id: userId, deletedAt: null },
      include: {
        userRoles: {
          include: { role: { include: { permissions: { include: { permission: true } } } } },
        },
        tenant: { select: { isActive: true, deletedAt: true } },
      },
    });
    if (!account || !account.isActive) return null;
    // Members of a suspended or deleted organization lose access immediately.
    if (account.tenantId && (!account.tenant?.isActive || account.tenant.deletedAt)) return null;

    const roles: string[] = [];
    const permissionsSet = new Set<string>();
    let rank = 0;
    for (const ar of account.userRoles) {
      roles.push(ar.role.name);
      if (ar.role.rank > rank) rank = ar.role.rank;
      for (const rp of ar.role.permissions) {
        permissionsSet.add(rp.permission.name);
      }
    }
    // Defence in depth: the control plane is reserved to platform operators.
    if (account.type !== UserType.SYSTEM) {
      for (const p of CONTROL_PLANE_PERMISSIONS) permissionsSet.delete(p);
    }

    const user: RequestUser = {
      id: account.id,
      email: account.email,
      type: account.type,
      tenantId: account.tenantId,
      isActive: account.isActive,
      isEmailVerified: account.isEmailVerified,
      mustChangePassword: account.mustChangePassword,
      roles,
      permissions: [...permissionsSet],
      rank,
      passwordChangedAt: account.passwordChangedAt,
    };

    if (!tx) this.rbacCache.set(userId, user);
    return user;
  }

  // --- Token issuance / signing -------------------------------------------

  /** Privileged sessions (staff and above) get a shorter refresh lifetime. */
  isPrivileged(rank: number): boolean {
    return rank >= STAFF_RANK;
  }

  async issueTokens(user: RequestUser, ctx: RequestContext): Promise<TokenPair> {
    const privileged = this.isPrivileged(user.rank);
    const raw = generateLinkToken();
    const refreshExpiresAt = this.refreshExpiry(privileged);

    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(raw),
        expiresAt: refreshExpiresAt,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      },
    });

    const accessToken = this.signAccessToken(user);
    const refreshToken = this.signRefreshToken(user.id, raw, privileged);
    return { accessToken, refreshToken, refreshExpiresAt };
  }

  signAccessToken(user: RequestUser): string {
    const payload: JwtPayload = { sub: user.id, type: user.type };
    return this.jwtService.sign(payload);
  }

  signRefreshToken(userId: string, raw: string, privileged = false): string {
    // The raw bytes are the actual secret; the JWT just transports them signed
    // so a leaked DB row (which only has the hash) cannot forge one.
    return this.jwtService.sign(
      { sub: userId, jti: raw },
      {
        secret: this.configService.getOrThrow<string>('jwt.refreshSecret'),
        expiresIn: this.refreshExpiresInSpec(privileged),
      },
    );
  }

  /** The configured refresh lifetime spec, shorter for privileged sessions. */
  private refreshExpiresInSpec(privileged: boolean): DurationSpec {
    return privileged
      ? this.configService.get<DurationSpec>('jwt.privilegedRefreshExpiresIn', '1d')
      : this.configService.get<DurationSpec>('jwt.refreshExpiresIn', '7d');
  }

  refreshExpiry(privileged = false): Date {
    const spec = this.refreshExpiresInSpec(privileged);
    const match = spec.match(/^(\d+)([dhm])$/);
    const now = new Date();
    if (!match) {
      now.setDate(now.getDate() + 7);
      return now;
    }
    const value = parseInt(match[1], 10);
    switch (match[2]) {
      case 'd':
        now.setDate(now.getDate() + value);
        break;
      case 'h':
        now.setHours(now.getHours() + value);
        break;
      case 'm':
        now.setMinutes(now.getMinutes() + value);
        break;
    }
    return now;
  }

  // --- Lockout -------------------------------------------------------------

  /**
   * Count a failed credential check. Reaching the threshold locks the account
   * for a duration that doubles with each consecutive lockout (reset by the
   * next successful login), capped at `loginLockoutMaxDurationMinutes`.
   */
  async recordFailedLoginAttempt(userId: string): Promise<void> {
    const threshold = this.configService.get<number>('security.loginLockoutThreshold', 5);

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { failedLoginAttempts: { increment: 1 } },
      select: { failedLoginAttempts: true, lockoutCount: true },
    });
    if (updated.failedLoginAttempts < threshold) return;

    const minutes = lockoutDurationMinutes(
      updated.lockoutCount,
      this.configService.get<number>('security.loginLockoutDurationMinutes', 15),
      this.configService.get<number>('security.loginLockoutMaxDurationMinutes', 60),
    );
    // Guarded on the counter so concurrent failures that all crossed the
    // threshold lock (and escalate) only once.
    await this.prisma.user.updateMany({
      where: { id: userId, failedLoginAttempts: { gte: threshold } },
      data: {
        lockedUntil: new Date(Date.now() + minutes * 60_000),
        failedLoginAttempts: 0,
        lockoutCount: { increment: 1 },
      },
    });
  }
}
