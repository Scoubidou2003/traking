import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { ConflictException, NotFoundException } from '../../common/exceptions/custom-exceptions';
import { clampPagination } from '../../common/utils/pagination.util';
import { t } from '../../common/i18n/translate.util';
import { CreateTenantDto, UpdateTenantDto } from './dto/tenants.dto';
import { stampCreate, stampSoftDelete, stampUpdate } from '../../common/utils/actor-stamp.util';

/**
 * TenantsService — system-level tenant registry, managed by SYSTEM_ADMIN.
 *
 * This is the registry + per-user link. Row-level isolation of tenant-owned
 * data is scaffolded via `tenantScope` (common/authz) but not yet enforced on
 * every query — see the tenants docs for the follow-up.
 */
@Injectable()
export class TenantsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(opts: { page?: number; limit?: number } = {}) {
    const { page, limit, skip } = clampPagination(opts.page, opts.limit);
    const where: Prisma.TenantWhereInput = { deletedAt: null };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.tenant.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take: limit }),
      this.prisma.tenant.count({ where }),
    ]);
    return { data, total, page, limit };
  }

  async findOne(id: string) {
    const tenant = await this.prisma.tenant.findFirst({ where: { id, deletedAt: null } });
    if (!tenant) throw new NotFoundException(t('common.tenants.notFound', 'Tenant not found'));
    return tenant;
  }

  async create(dto: CreateTenantDto, actorId: string) {
    const existing = await this.prisma.tenant.findUnique({ where: { slug: dto.slug } });
    if (existing) {
      throw new ConflictException(
        t('common.tenants.slugExists', 'A tenant with this slug already exists'),
      );
    }
    return this.prisma.tenant.create({
      data: { name: dto.name, slug: dto.slug, ...stampCreate(actorId) },
    });
  }

  async update(id: string, dto: UpdateTenantDto) {
    await this.findOne(id);
    return this.prisma.tenant.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        ...stampUpdate(),
      },
    });
  }

  /** Soft-delete. Users keep their tenantId (FK is Restrict) but the tenant is hidden. */
  async remove(id: string) {
    await this.findOne(id);
    await this.prisma.tenant.update({
      where: { id },
      data: { ...stampSoftDelete(), isActive: false },
    });
  }
}
