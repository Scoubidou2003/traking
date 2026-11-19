import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, UserType } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../database/prisma.service';
import { RequestUser } from '../../common/authz/types';
import { requireTenantId } from '../../common/authz/tenant-context';
import { LogisticsRole, ORGANIZATION_ROLE_NAMES } from '../../common/authz/logistics-rbac';
import { maxRank } from '../../common/authz/roles';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '../../common/exceptions/custom-exceptions';
import { generateTemporaryPassword } from '../../common/utils/password-generator.util';
import { t } from '../../common/i18n/translate.util';
import { CreateMemberDto, UpdateMemberDto } from './dto/organizations.dto';

export interface NewMemberInput {
  tenantId: string;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string;
  role: string;
  /** Rank of whoever creates the member; the role must be strictly below it. */
  actorRank: number;
  actorId: string;
  courier?: { displayName?: string; vehicleType?: string; agencyId?: string };
}

/**
 * Members of an organization. A member is a User whose `tenantId` is the
 * organization, with exactly one organization role. Every query is confined to
 * the caller's tenant, and a member can only be managed by a strictly
 * higher-ranked colleague (same rule as the platform-wide UsersService).
 *
 * New members receive a temporary password that is returned ONCE to the
 * creator and must be changed at first sign-in (mustChangePassword) — field
 * staff frequently have no mailbox, so email delivery is not assumed.
 */
@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async list(user: RequestUser) {
    const tenantId = requireTenantId(user);
    const users = await this.prisma.user.findMany({
      where: { tenantId, deletedAt: null },
      include: {
        profile: true,
        userRoles: { include: { role: true } },
        courierProfile: { select: { id: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    return users.map((u) => this.project(u));
  }

  async create(dto: CreateMemberDto, user: RequestUser) {
    return this.createMember({
      tenantId: requireTenantId(user),
      email: dto.email,
      firstName: dto.firstName,
      lastName: dto.lastName,
      phone: dto.phone,
      role: dto.role,
      actorRank: user.rank,
      actorId: user.id,
    });
  }

  /** Shared by members, couriers and the platform console (owner creation). */
  async createMember(input: NewMemberInput, tx?: Prisma.TransactionClient) {
    const email = input.email.trim().toLowerCase();
    const role = await this.assignableRole(input.role, input.actorRank);
    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(
      temporaryPassword,
      this.config.get<number>('security.bcryptRounds', 12),
    );

    const work = async (db: Prisma.TransactionClient) => {
      const existing = await db.user.findUnique({ where: { email }, select: { id: true } });
      if (existing)
        throw new ConflictException(t('common.users.emailInUse', 'Email already in use'));
      const created = await db.user.create({
        data: {
          email,
          password: passwordHash,
          type: UserType.MEMBER,
          tenantId: input.tenantId,
          isEmailVerified: true,
          emailVerifiedAt: new Date(),
          mustChangePassword: true,
          createdBy: input.actorId,
          profile: {
            create: { firstName: input.firstName, lastName: input.lastName, phone: input.phone },
          },
          userRoles: { create: { roleId: role.id, createdBy: input.actorId } },
        },
      });
      if (role.name === LogisticsRole.COURIER) {
        if (input.courier?.agencyId) {
          const agency = await db.agency.findFirst({
            where: { id: input.courier.agencyId, tenantId: input.tenantId },
            select: { id: true },
          });
          if (!agency)
            throw new NotFoundException(t('logistics.agencies.notFound', 'Agency not found'));
        }
        await db.courierProfile.create({
          data: {
            tenantId: input.tenantId,
            userId: created.id,
            displayName:
              input.courier?.displayName || `${input.firstName} ${input.lastName}`.trim(),
            phone: input.phone,
            vehicleType: input.courier?.vehicleType,
            agencyId: input.courier?.agencyId,
            createdBy: input.actorId,
          },
        });
      }
      return created;
    };

    const created = tx ? await work(tx) : await this.prisma.$transaction(work);
    return { userId: created.id, email, role: role.name, temporaryPassword };
  }

  async update(userId: string, dto: UpdateMemberDto, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const target = await this.loadMember(userId, tenantId);
    if (target.id === user.id) {
      throw new ForbiddenException(
        t('logistics.members.notSelf', 'You cannot change your own membership'),
      );
    }
    this.assertCanManage(user, target);
    const role = dto.role ? await this.assignableRole(dto.role, user.rank) : null;

    await this.prisma.$transaction(async (tx) => {
      if (role) {
        await tx.userRole.deleteMany({ where: { userId } });
        await tx.userRole.create({ data: { userId, roleId: role.id, createdBy: user.id } });
        if (role.name === LogisticsRole.COURIER && !target.courierProfile) {
          await tx.courierProfile.create({
            data: {
              tenantId,
              userId,
              displayName:
                [target.profile?.firstName, target.profile?.lastName].filter(Boolean).join(' ') ||
                target.email,
              phone: target.profile?.phone,
              createdBy: user.id,
            },
          });
        }
      }
      if (dto.isActive !== undefined) {
        await tx.user.update({
          where: { id: userId },
          data: { isActive: dto.isActive, updatedBy: user.id },
        });
        if (target.courierProfile) {
          await tx.courierProfile.update({ where: { userId }, data: { isActive: dto.isActive } });
        }
        if (!dto.isActive) {
          await tx.refreshToken.updateMany({
            where: { userId, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
      }
    });
    const updated = await this.loadMember(userId, tenantId);
    return this.project(updated);
  }

  /** Issue a new temporary password (lost password for staff without email). */
  async resetPassword(userId: string, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const target = await this.loadMember(userId, tenantId);
    this.assertCanManage(user, target);
    const temporaryPassword = generateTemporaryPassword();
    const password = await bcrypt.hash(
      temporaryPassword,
      this.config.get<number>('security.bcryptRounds', 12),
    );
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: {
          password,
          mustChangePassword: true,
          failedLoginAttempts: 0,
          lockedUntil: null,
          updatedBy: user.id,
        },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    return { userId, temporaryPassword };
  }

  private async loadMember(userId: string, tenantId: string) {
    const target = await this.prisma.user.findFirst({
      where: { id: userId, tenantId, deletedAt: null },
      include: {
        profile: true,
        userRoles: { include: { role: true } },
        courierProfile: { select: { id: true } },
      },
    });
    if (!target) throw new NotFoundException(t('common.users.notFound', 'User not found'));
    return target;
  }

  private assertCanManage(actor: RequestUser, target: { userRoles: { role: { rank: number } }[] }) {
    if (actor.rank <= maxRank(target.userRoles.map((ur) => ur.role.rank))) {
      throw new ForbiddenException(
        t(
          'common.users.insufficientRank',
          'You cannot manage a user with equal or higher privileges',
        ),
      );
    }
  }

  private async assignableRole(name: string, actorRank: number) {
    if (!ORGANIZATION_ROLE_NAMES.includes(name)) {
      throw new BadRequestException(
        t('logistics.members.invalidRole', 'This role cannot be granted here'),
      );
    }
    const role = await this.prisma.role.findUnique({ where: { name } });
    if (!role)
      throw new BadRequestException(
        t('common.users.rolesDoNotExist', 'One or more roles do not exist'),
      );
    if (role.rank >= actorRank) {
      throw new ForbiddenException(
        t(
          'common.users.cannotGrantHigherRole',
          'You cannot grant a role at or above your own privilege level',
        ),
      );
    }
    return role;
  }

  private project(u: {
    id: string;
    email: string;
    isActive: boolean;
    mustChangePassword: boolean;
    lastLoginAt: Date | null;
    createdAt: Date;
    profile: { firstName: string | null; lastName: string | null; phone: string | null } | null;
    userRoles: { role: { name: string; rank: number } }[];
    courierProfile: { id: string } | null;
  }) {
    return {
      id: u.id,
      email: u.email,
      firstName: u.profile?.firstName ?? null,
      lastName: u.profile?.lastName ?? null,
      phone: u.profile?.phone ?? null,
      isActive: u.isActive,
      pendingFirstLogin: u.mustChangePassword,
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
      roles: u.userRoles.map((ur) => ur.role.name),
      rank: maxRank(u.userRoles.map((ur) => ur.role.rank)),
      courierProfileId: u.courierProfile?.id ?? null,
    };
  }
}
