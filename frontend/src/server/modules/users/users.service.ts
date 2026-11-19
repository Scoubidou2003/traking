import { Injectable } from '@/server/core/nest';
import { ConfigService } from '@/server/config';
import { LoginMethod, Prisma, UserType } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { PrismaService } from '@/server/db/prisma';
import { EmailService } from '@/server/modules/email/email.service';
import { LoggerService } from '@/server/logging/logger';
import { RequestUser } from '@/server/common/authz/types';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@/server/http/exceptions';
import {
  CreateUserDto,
  SetUserRolesDto,
  UpdateUserDto,
} from '@/server/modules/users/dto/user-management.dto';
import { UpdateProfileDto } from '@/server/modules/users/dto/update-profile.dto';
import { clampPagination } from '@/server/common/utils/pagination.util';
import { generateTemporaryPassword } from '@/server/common/utils/password-generator.util';
import { STAFF_RANK, maxRank } from '@/server/common/authz/roles';
import { t } from '@/server/i18n/translate';

/**
 * UsersService — the single home of user management.
 *
 * Self-service (any signed-in account): getOwnProfile / updateOwnProfile.
 * Administration (permission-guarded): list / findOne / create / update /
 * disable / enable / hardDelete / setRoles. Admin accounts are ordinary
 * accounts distinguished by their `kind`; a caller with `users:read` sees
 * everyone, and RBAC — not a separate table — decides who may manage whom.
 */
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly logger: LoggerService,
    private readonly emailService: EmailService
  ) {}

  // ---------------------------------------------------------------------------
  // Self-service
  // ---------------------------------------------------------------------------

  /**
   * Returns the signed-in caller's profile. Works for any account kind
   * (USER, ADMIN, SUPER_ADMIN) — /users/me is a self endpoint.
   */
  async getOwnProfile(userId: string): Promise<{
    id: string;
    email: string;
    type: UserType;
    isEmailVerified: boolean;
    firstName: string | null;
    lastName: string | null;
    phone: string | null;
    avatar: string | null;
    bio: string | null;
    createdAt: Date;
  }> {
    const account = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      include: { profile: true },
    });
    if (!account) throw new NotFoundException(t('common.users.notFound', 'User not found'));
    return {
      id: account.id,
      email: account.email,
      type: account.type,
      isEmailVerified: account.isEmailVerified,
      firstName: account.profile?.firstName ?? null,
      lastName: account.profile?.lastName ?? null,
      phone: account.profile?.phone ?? null,
      avatar: account.profile?.avatar ?? null,
      bio: account.profile?.bio ?? null,
      createdAt: account.createdAt,
    };
  }

  async updateOwnProfile(userId: string, dto: UpdateProfileDto): Promise<void> {
    await this.prisma.profile.update({
      where: { userId },
      data: {
        ...(dto.firstName !== undefined && { firstName: dto.firstName }),
        ...(dto.lastName !== undefined && { lastName: dto.lastName }),
        ...(dto.phone !== undefined && { phone: dto.phone }),
        ...(dto.bio !== undefined && { bio: dto.bio }),
      },
    });
  }

  // ---------------------------------------------------------------------------
  // Administration
  // ---------------------------------------------------------------------------

  async list(opts: { page: number; limit: number; type?: UserType; search?: string }) {
    const { page, limit, skip } = clampPagination(opts.page, opts.limit);
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      ...(opts.type && { type: opts.type }),
      ...(opts.search && {
        OR: [
          { email: { contains: opts.search, mode: 'insensitive' } },
          { profile: { firstName: { contains: opts.search, mode: 'insensitive' } } },
          { profile: { lastName: { contains: opts.search, mode: 'insensitive' } } },
        ],
      }),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        include: { profile: true, userRoles: { include: { role: true } } },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return { data: data.map(a => this.project(a)), total, page, limit };
  }

  async findOne(id: string) {
    const account = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      include: { profile: true, userRoles: { include: { role: true } } },
    });
    if (!account) throw new NotFoundException(t('common.users.notFound', 'User not found'));
    return this.project(account);
  }

  async create(dto: CreateUserDto, actor: RequestUser) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictException(t('common.users.emailInUse', 'Email already in use'));

    // Authority is role-based: the actor may only grant roles below their own
    // rank (no self- or peer-escalation). The created user's privilege level is
    // the max rank of the roles granted.
    const roles = dto.roleIds?.length ? await this.loadAssignableRoles(dto.roleIds, actor) : [];
    const createdRank = maxRank(roles.map(r => r.rank));

    const loginMethod = dto.loginMethod ?? LoginMethod.PASSWORD;
    const otpOnly = loginMethod === LoginMethod.OTP;
    // PASSWORD or BOTH: real temp password the new user receives by email.
    // OTP only: random unguessable hash that is never sent — the account
    // signs in via /auth/login/request-otp.
    const temporaryPassword = otpOnly ? null : generateTemporaryPassword();
    const rounds = this.configService.get<number>('security.bcryptRounds', 12);
    const passwordHash = otpOnly
      ? await bcrypt.hash(crypto.randomBytes(32).toString('hex'), rounds)
      : await bcrypt.hash(temporaryPassword as string, rounds);

    const account = await this.prisma.$transaction(async tx => {
      const a = await tx.user.create({
        data: {
          email: dto.email,
          password: passwordHash,
          isEmailVerified: true,
          emailVerifiedAt: new Date(),
          // OTP-only admins have no temp password to rotate, so the lockout
          // doesn't apply. PASSWORD and BOTH still funnel through the
          // change-initial-password flow.
          mustChangePassword: !otpOnly,
          loginMethod,
          createdBy: actor.id,
        },
      });
      await tx.profile.create({
        data: { userId: a.id, firstName: dto.firstName, lastName: dto.lastName },
      });
      if (dto.roleIds?.length) {
        await tx.userRole.createMany({
          data: dto.roleIds.map(roleId => ({ userId: a.id, roleId, createdBy: actor.id })),
        });
      }
      return a;
    });

    // Staff accounts (any elevated role) get an invite email with their
    // credentials; plain members do not (self-service password reset instead).
    if (createdRank >= STAFF_RANK) {
      // Default lives once in configuration.ts (app.frontendUrl); no literal here.
      const frontendUrl = this.configService.get<string>('app.frontendUrl');
      const fullName = [dto.firstName, dto.lastName].filter(Boolean).join(' ') || undefined;

      const result = otpOnly
        ? await this.emailService.sendOtpAdminInviteEmail(account.email, {
            userName: fullName,
            invitedBy: actor.email,
          })
        : await this.emailService.sendEmail({
            to: account.email,
            subject: t('email.adminInvite.subject', 'Your administrator account'),
            template: 'admin-invite',
            context: {
              email: account.email,
              temporaryPassword,
              userName: fullName ?? null,
              invitedBy: actor.email,
              loginUrl: `${frontendUrl}/login`,
            },
          });
      if (!result.success) {
        this.logger.error(
          `Failed to send admin invite to user ${account.id}`,
          undefined,
          'UsersService'
        );
      }
    }

    return this.findOne(account.id);
  }

  async update(id: string, dto: UpdateUserDto, actor: RequestUser) {
    const account = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      include: { profile: true, userRoles: { include: { role: true } } },
    });
    if (!account) throw new NotFoundException(t('common.users.notFound', 'User not found'));
    this.assertCanManage(actor, account);

    const profileData: Prisma.ProfileUpdateInput = {};
    if (dto.firstName !== undefined) profileData.firstName = dto.firstName;
    if (dto.lastName !== undefined) profileData.lastName = dto.lastName;
    if (dto.phone !== undefined) profileData.phone = dto.phone;
    if (dto.bio !== undefined) profileData.bio = dto.bio;

    await this.prisma.$transaction(async tx => {
      if (Object.keys(profileData).length > 0) {
        await tx.profile.update({ where: { userId: id }, data: profileData });
      }
      if (dto.isActive !== undefined || dto.loginMethod !== undefined) {
        await tx.user.update({
          where: { id },
          data: {
            ...(dto.isActive !== undefined && { isActive: dto.isActive }),
            ...(dto.loginMethod !== undefined && { loginMethod: dto.loginMethod }),
            updatedBy: actor.id,
            ...(dto.isActive === false && {
              lockedUntil: null,
              failedLoginAttempts: 0,
              lockoutCount: 0,
            }),
          },
        });
        if (dto.isActive === false) {
          await tx.refreshToken.updateMany({
            where: { userId: id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
      }
    });

    return this.findOne(id);
  }

  async disable(id: string, actor: RequestUser) {
    return this.update(id, { isActive: false }, actor);
  }

  async enable(id: string, actor: RequestUser) {
    return this.update(id, { isActive: true }, actor);
  }

  async hardDelete(id: string, actor: RequestUser) {
    const account = await this.prisma.user.findUnique({
      where: { id },
      include: { userRoles: { include: { role: true } } },
    });
    if (!account) throw new NotFoundException(t('common.users.notFound', 'User not found'));
    this.assertCanManage(actor, account);
    if (account.id === actor.id) {
      throw new ForbiddenException(
        t('common.users.cannotDeleteSelf', 'You cannot delete your own account')
      );
    }
    await this.prisma.user.delete({ where: { id } });
  }

  async setRoles(id: string, dto: SetUserRolesDto, actor: RequestUser) {
    const account = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      include: { userRoles: { include: { role: true } } },
    });
    if (!account) throw new NotFoundException(t('common.users.notFound', 'User not found'));
    this.assertCanManage(actor, account);
    await this.loadAssignableRoles(dto.roleIds, actor);

    await this.prisma.$transaction(async tx => {
      await tx.userRole.deleteMany({ where: { userId: id } });
      if (dto.roleIds.length > 0) {
        await tx.userRole.createMany({
          data: dto.roleIds.map(roleId => ({ userId: id, roleId, createdBy: actor.id })),
        });
      }
    });

    return this.findOne(id);
  }

  // ---------------------------------------------------------------------------

  /**
   * The actor may only act on a target of strictly lower rank. Blocks managing
   * peers or superiors (and, via equal-rank, managing oneself through the admin
   * surface — use the self-service /users/me endpoints instead).
   */
  private assertCanManage(
    actor: RequestUser,
    target: { userRoles: { role: { rank: number } }[] }
  ): void {
    const targetRank = maxRank(target.userRoles.map(ur => ur.role.rank));
    if (actor.rank <= targetRank) {
      throw new ForbiddenException(
        t(
          'common.users.insufficientRank',
          'You cannot manage a user with equal or higher privileges'
        )
      );
    }
  }

  /**
   * Validate that every role id exists and is assignable by the actor — i.e.
   * below the actor's own rank (no self- or peer-escalation, and a SYSTEM_ADMIN
   * role can only be granted by a higher-ranked actor). Returns the roles.
   */
  private async loadAssignableRoles(
    roleIds: string[],
    actor: RequestUser
  ): Promise<{ id: string; name: string; rank: number }[]> {
    const rows = await this.prisma.role.findMany({
      where: { id: { in: roleIds } },
      select: {
        id: true,
        name: true,
        rank: true,
        permissions: { select: { permission: { select: { name: true } } } },
      },
    });
    const roles = rows.map(({ permissions: _p, ...r }) => r);
    if (roles.length !== roleIds.length) {
      throw new BadRequestException(
        t('common.users.rolesDoNotExist', 'One or more roles do not exist')
      );
    }
    const tooHigh = roles.find(r => r.rank >= actor.rank);
    if (tooHigh) {
      throw new ForbiddenException(
        t(
          'common.users.cannotGrantHigherRole',
          'You cannot grant a role at or above your own privilege level'
        )
      );
    }
    // Rank alone is not enough (a custom role has rank 0): a role carrying any
    // permission the actor does not hold cannot be granted by that actor.
    const held = new Set(actor.permissions);
    if (rows.some(r => r.permissions.some(rp => !held.has(rp.permission.name)))) {
      throw new ForbiddenException(
        t('common.roles.cannotGrantPermission', 'You cannot grant a permission you do not hold')
      );
    }
    return roles;
  }

  private project(user: {
    id: string;
    email: string;
    type: UserType;
    isActive: boolean;
    isEmailVerified: boolean;
    mustChangePassword: boolean;
    loginMethod: LoginMethod;
    lastLoginAt: Date | null;
    createdAt: Date;
    profile: { firstName: string | null; lastName: string | null } | null;
    userRoles: { role: { id: string; name: string } }[];
  }) {
    return {
      id: user.id,
      email: user.email,
      type: user.type,
      isActive: user.isActive,
      isEmailVerified: user.isEmailVerified,
      mustChangePassword: user.mustChangePassword,
      loginMethod: user.loginMethod,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
      firstName: user.profile?.firstName ?? null,
      lastName: user.profile?.lastName ?? null,
      roles: user.userRoles.map((ar: { role: { id: string; name: string } }) => ({
        id: ar.role.id,
        name: ar.role.name,
      })),
    };
  }
}
