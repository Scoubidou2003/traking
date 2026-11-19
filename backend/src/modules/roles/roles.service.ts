import type { RequestUser } from '../../common/authz/types';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '../../common/exceptions/custom-exceptions';
import { CreateRoleDto, SetRolePermissionsDto, UpdateRoleDto } from './dto/roles.dto';
import { t } from '../../common/i18n/translate.util';
import { clampPagination } from '../../common/utils/pagination.util';
import { stampSoftDelete, stampUpdate } from '../../common/utils/actor-stamp.util';

@Injectable()
export class RolesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(opts: { page?: number; limit?: number } = {}) {
    const where = { deletedAt: null };
    const { page, limit, skip } = clampPagination(opts.page, opts.limit);
    const [data, total] = await this.prisma.$transaction([
      this.prisma.role.findMany({
        where,
        orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
        include: { permissions: { include: { permission: true } } },
        skip,
        take: limit,
      }),
      this.prisma.role.count({ where }),
    ]);
    return { data, total, page, limit };
  }

  async findOne(id: string) {
    const role = await this.prisma.role.findFirst({
      where: { id, deletedAt: null },
      include: { permissions: { include: { permission: true } } },
    });
    if (!role) throw new NotFoundException(t('common.roles.notFound', 'Role not found'));
    return role;
  }

  async create(dto: CreateRoleDto, actor: RequestUser) {
    const actorId = actor.id;
    if (dto.permissionIds?.length) {
      await this.assertPermissionsExist(dto.permissionIds);
      await this.assertGrantable(dto.permissionIds, actor);
    }
    const existing = await this.prisma.role.findUnique({ where: { name: dto.name } });
    if (existing)
      throw new ConflictException(
        t('common.roles.nameExists', 'Role with this name already exists'),
      );

    const role = await this.prisma.$transaction(async (tx) => {
      const r = await tx.role.create({
        data: {
          name: dto.name,
          description: dto.description,
          createdBy: actorId,
        },
      });
      if (dto.permissionIds?.length) {
        await tx.rolePermission.createMany({
          data: dto.permissionIds.map((permissionId) => ({ roleId: r.id, permissionId })),
        });
      }
      return r;
    });
    return this.findOne(role.id);
  }

  async update(id: string, dto: UpdateRoleDto) {
    const role = await this.prisma.role.findFirst({ where: { id, deletedAt: null } });
    if (!role) throw new NotFoundException(t('common.roles.notFound', 'Role not found'));
    if (role.isSystem)
      throw new ForbiddenException(
        t('common.roles.systemImmutable', 'System roles cannot be modified'),
      );
    if (dto.name && dto.name !== role.name) {
      const collision = await this.prisma.role.findUnique({ where: { name: dto.name } });
      if (collision)
        throw new ConflictException(
          t('common.roles.nameExists', 'Role with this name already exists'),
        );
    }
    await this.prisma.role.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...stampUpdate(),
      },
    });
    return this.findOne(id);
  }

  async remove(id: string) {
    const role = await this.prisma.role.findFirst({ where: { id, deletedAt: null } });
    if (!role) throw new NotFoundException(t('common.roles.notFound', 'Role not found'));
    if (role.isSystem)
      throw new ForbiddenException(
        t('common.roles.systemUndeletable', 'System roles cannot be deleted'),
      );
    await this.prisma.role.update({ where: { id }, data: stampSoftDelete() });
  }

  async setPermissions(id: string, dto: SetRolePermissionsDto, actor: RequestUser) {
    const role = await this.prisma.role.findFirst({ where: { id, deletedAt: null } });
    if (!role) throw new NotFoundException(t('common.roles.notFound', 'Role not found'));
    if (role.isSystem)
      throw new ForbiddenException(
        t('common.roles.systemPermsReadonly', 'System role permissions are read-only'),
      );
    await this.assertPermissionsExist(dto.permissionIds);
    await this.assertGrantable(dto.permissionIds, actor);

    await this.prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId: id } });
      if (dto.permissionIds.length > 0) {
        await tx.rolePermission.createMany({
          data: dto.permissionIds.map((permissionId) => ({ roleId: id, permissionId })),
        });
      }
    });

    return this.findOne(id);
  }

  /**
   * No privilege escalation through roles: a role may only carry permissions
   * the actor holds. A platform SUPER_ADMIN, who has neither the control-plane
   * (tenants, feature flags, system settings) nor the tenant logistics
   * permissions, can therefore never mint a role granting them.
   */
  private async assertGrantable(ids: string[], actor: RequestUser) {
    const perms = await this.prisma.permission.findMany({
      where: { id: { in: ids } },
      select: { name: true },
    });
    const held = new Set(actor.permissions);
    if (perms.some((p) => !held.has(p.name))) {
      throw new ForbiddenException(
        t('common.roles.cannotGrantPermission', 'You cannot grant a permission you do not hold'),
      );
    }
  }

  private async assertPermissionsExist(ids: string[]) {
    const found = await this.prisma.permission.count({ where: { id: { in: ids } } });
    if (found !== ids.length) {
      throw new BadRequestException(
        t('common.roles.permissionsDoNotExist', 'One or more permissions do not exist'),
      );
    }
  }
}
