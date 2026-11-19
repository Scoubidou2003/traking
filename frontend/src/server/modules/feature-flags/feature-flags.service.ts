import { Injectable } from '@/server/core/nest';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/server/db/prisma';
import { LoggerService } from '@/server/logging/logger';
import { ConflictException, ForbiddenException, NotFoundException } from '@/server/http/exceptions';
import { clampPagination } from '@/server/common/utils/pagination.util';
import { t } from '@/server/i18n/translate';
import { resolveAll } from '@/server/modules/feature-flags/feature-flag.evaluator';
import {
  CreateFeatureFlagDto,
  SetFeatureOverrideDto,
  UpdateFeatureFlagDto,
} from '@/server/modules/feature-flags/dto/feature-flags.dto';

/**
 * FeatureFlagsService — the single home of feature/module activation.
 *
 * Resolution (for the bootstrap endpoint and FeatureGuard) is delegated to the
 * pure `feature-flag.evaluator`; this service owns persistence and the admin
 * CRUD over flags and their per-account overrides.
 */
@Injectable()
export class FeatureFlagsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: LoggerService
  ) {}

  // ---------------------------------------------------------------------------
  // Resolution (self-service + guard)
  // ---------------------------------------------------------------------------

  /**
   * Resolve every flag for one account → `{ key: enabled }`. Powers
   * `GET /features`, which the frontend reads once at bootstrap to decide which
   * modules/sub-features to render.
   */
  async resolveForUser(userId: string): Promise<Record<string, boolean>> {
    const [flags, overrides] = await Promise.all([
      this.prisma.featureFlag.findMany({ select: { key: true, enabled: true } }),
      this.prisma.featureFlagOverride.findMany({
        where: { userId },
        select: { enabled: true, flag: { select: { key: true } } },
      }),
    ]);

    return resolveAll(
      flags,
      overrides.map(o => ({ key: o.flag.key, enabled: o.enabled }))
    );
  }

  /**
   * Single-flag check used by FeatureGuard. The flag catalogue is small, so we
   * resolve the whole map and pick the key — swap for a short-TTL cache keyed by
   * userId if this ever becomes hot.
   */
  async isEnabled(userId: string, key: string): Promise<boolean> {
    const resolved = await this.resolveForUser(userId);
    return resolved[key] ?? false;
  }

  // ---------------------------------------------------------------------------
  // Administration — flag definitions
  // ---------------------------------------------------------------------------

  async listFlags() {
    const flags = await this.prisma.featureFlag.findMany({
      orderBy: [{ isSystem: 'desc' }, { key: 'asc' }],
      include: { _count: { select: { overrides: true } } },
    });
    return flags.map(f => ({
      id: f.id,
      key: f.key,
      description: f.description,
      enabled: f.enabled,
      isSystem: f.isSystem,
      overrideCount: f._count.overrides,
      createdAt: f.createdAt,
      updatedAt: f.updatedAt,
    }));
  }

  async createFlag(dto: CreateFeatureFlagDto, actorId: string) {
    const existing = await this.prisma.featureFlag.findUnique({ where: { key: dto.key } });
    if (existing) {
      throw new ConflictException(
        t('featureFlags.alreadyExists', 'A feature flag with this key already exists')
      );
    }
    return this.prisma.featureFlag.create({
      data: {
        key: dto.key,
        description: dto.description,
        enabled: dto.enabled ?? false,
        createdBy: actorId,
        updatedBy: actorId,
      },
    });
  }

  async updateFlag(key: string, dto: UpdateFeatureFlagDto, actorId: string) {
    await this.getFlagOrThrow(key);
    return this.prisma.featureFlag.update({
      where: { key },
      data: {
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.enabled !== undefined && { enabled: dto.enabled }),
        updatedBy: actorId,
      },
    });
  }

  async deleteFlag(key: string) {
    const flag = await this.getFlagOrThrow(key);
    if (flag.isSystem) {
      throw new ForbiddenException(
        t('featureFlags.systemImmutable', 'System feature flags cannot be deleted')
      );
    }
    // Overrides cascade-delete via the FK.
    await this.prisma.featureFlag.delete({ where: { key } });
  }

  // ---------------------------------------------------------------------------
  // Administration — per-account overrides
  // ---------------------------------------------------------------------------

  async listOverrides(key: string, opts: { page: number; limit: number }) {
    const flag = await this.getFlagOrThrow(key);
    const { page, limit, skip } = clampPagination(opts.page, opts.limit);
    const where: Prisma.FeatureFlagOverrideWhereInput = { flagId: flag.id };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.featureFlagOverride.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        select: {
          id: true,
          userId: true,
          enabled: true,
          createdAt: true,
          user: { select: { email: true } },
        },
      }),
      this.prisma.featureFlagOverride.count({ where }),
    ]);

    return {
      data: data.map(o => ({
        id: o.id,
        userId: o.userId,
        email: o.user.email,
        enabled: o.enabled,
        createdAt: o.createdAt,
      })),
      total,
      page,
      limit,
    };
  }

  /** Upsert an override — set the flag ON or OFF for one account. */
  async setOverride(key: string, dto: SetFeatureOverrideDto, actorId: string) {
    const flag = await this.getFlagOrThrow(key);

    const account = await this.prisma.user.findFirst({
      where: { id: dto.userId, deletedAt: null },
      select: { id: true },
    });
    if (!account) {
      throw new NotFoundException(t('featureFlags.accountNotFound', 'User not found'));
    }

    const override = await this.prisma.featureFlagOverride.upsert({
      where: { flagId_userId: { flagId: flag.id, userId: dto.userId } },
      create: {
        flagId: flag.id,
        userId: dto.userId,
        enabled: dto.enabled,
        createdBy: actorId,
      },
      update: { enabled: dto.enabled },
    });

    this.logger.log(
      `Feature "${key}" override ${dto.enabled ? 'ON' : 'OFF'} for account ${dto.userId}`,
      'FeatureFlagsService'
    );
    return override;
  }

  async removeOverride(key: string, userId: string) {
    const flag = await this.getFlagOrThrow(key);
    const existing = await this.prisma.featureFlagOverride.findUnique({
      where: { flagId_userId: { flagId: flag.id, userId } },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException(t('featureFlags.overrideNotFound', 'Override not found'));
    }
    await this.prisma.featureFlagOverride.delete({ where: { id: existing.id } });
  }

  // ---------------------------------------------------------------------------

  private async getFlagOrThrow(key: string) {
    const flag = await this.prisma.featureFlag.findUnique({ where: { key } });
    if (!flag) {
      throw new NotFoundException(t('featureFlags.notFound', 'Feature flag not found'));
    }
    return flag;
  }
}
