import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '../../common/exceptions/custom-exceptions';
import { CreatePermissionDto } from './dto/permissions.dto';
import { t } from '../../common/i18n/translate.util';
import { clampPagination } from '../../common/utils/pagination.util';
import { stampCreate } from '../../common/utils/actor-stamp.util';

@Injectable()
export class PermissionsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(opts: { page?: number; limit?: number } = {}) {
    const { page, limit, skip } = clampPagination(opts.page, opts.limit);
    const [data, total] = await this.prisma.$transaction([
      this.prisma.permission.findMany({
        orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.permission.count(),
    ]);
    return { data, total, page, limit };
  }

  async findOne(id: string) {
    const p = await this.prisma.permission.findUnique({ where: { id } });
    if (!p) throw new NotFoundException(t('common.permissions.notFound', 'Permission not found'));
    return p;
  }

  async create(dto: CreatePermissionDto) {
    const existing = await this.prisma.permission.findUnique({ where: { name: dto.name } });
    if (existing)
      throw new ConflictException(
        t('common.permissions.nameExists', 'Permission with this name already exists'),
      );
    return this.prisma.permission.create({
      data: {
        name: dto.name,
        resource: dto.resource,
        action: dto.action,
        description: dto.description,
        ...stampCreate(),
      },
    });
  }

  async remove(id: string) {
    const p = await this.prisma.permission.findUnique({ where: { id } });
    if (!p) throw new NotFoundException(t('common.permissions.notFound', 'Permission not found'));
    if (p.isSystem)
      throw new ForbiddenException(
        t('common.permissions.systemUndeletable', 'System permissions cannot be deleted'),
      );
    await this.prisma.permission.delete({ where: { id } });
  }
}
