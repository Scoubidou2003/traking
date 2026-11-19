import { Injectable } from '@nestjs/common';
import { Prisma, SettingValueType, SystemSetting } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { BadRequestException, NotFoundException } from '../../common/exceptions/custom-exceptions';
import { t } from '../../common/i18n/translate.util';
import { UpsertSystemSettingDto } from './dto/system-settings.dto';

/** A setting with its value redacted for callers who may read but not manage. */
export type ProjectedSetting = Omit<SystemSetting, 'value'> & { value: unknown };

@Injectable()
export class SystemSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Whether `value` matches the declared `valueType`.
   *
   * Json columns accept anything, so without this check a NUMBER setting could
   * silently hold `"30"` and every reader would have to re-parse defensively.
   */
  private assertValueMatchesType(value: unknown, valueType: SettingValueType): void {
    const ok =
      valueType === SettingValueType.STRING
        ? typeof value === 'string'
        : valueType === SettingValueType.NUMBER
          ? typeof value === 'number' && Number.isFinite(value)
          : valueType === SettingValueType.BOOLEAN
            ? typeof value === 'boolean'
            : value !== undefined;

    if (!ok) {
      throw new BadRequestException(
        t(
          'common.systemSettings.valueTypeMismatch',
          `Value does not match the declared type ${valueType}`,
        ),
      );
    }
  }

  /** Blank the value unless the caller may manage settings. */
  private project(setting: SystemSetting, canManage: boolean): ProjectedSetting {
    if (setting.isSecret && !canManage) return { ...setting, value: null };
    return setting;
  }

  async list(canManage: boolean): Promise<ProjectedSetting[]> {
    const settings = await this.prisma.systemSetting.findMany({ orderBy: { key: 'asc' } });
    return settings.map((setting) => this.project(setting, canManage));
  }

  async findByKey(key: string, canManage: boolean): Promise<ProjectedSetting> {
    const setting = await this.prisma.systemSetting.findUnique({ where: { key } });
    if (!setting) {
      throw new NotFoundException(t('common.systemSettings.notFound', 'Setting not found'));
    }
    return this.project(setting, canManage);
  }

  /**
   * Create or update by key.
   *
   * `valueType`, `description` and `isSecret` are only applied when supplied, so
   * updating just the value of an existing setting cannot silently reset its
   * metadata. `isSystem` is never settable over the API — it is a seed-time
   * property.
   */
  async upsert(dto: UpsertSystemSettingDto, actorId: string): Promise<SystemSetting> {
    const existing = await this.prisma.systemSetting.findUnique({ where: { key: dto.key } });
    const valueType = dto.valueType ?? existing?.valueType ?? SettingValueType.STRING;
    this.assertValueMatchesType(dto.value, valueType);

    const value = dto.value as Prisma.InputJsonValue;

    return this.prisma.systemSetting.upsert({
      where: { key: dto.key },
      create: {
        key: dto.key,
        value,
        valueType,
        description: dto.description ?? null,
        isSecret: dto.isSecret ?? false,
        updatedBy: actorId,
      },
      update: {
        value,
        ...(dto.valueType !== undefined && { valueType: dto.valueType }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.isSecret !== undefined && { isSecret: dto.isSecret }),
        updatedBy: actorId,
      },
    });
  }

  /** Hard delete. Refuses seeded rows the application itself reads. */
  async remove(key: string): Promise<void> {
    const setting = await this.prisma.systemSetting.findUnique({ where: { key } });
    if (!setting) {
      throw new NotFoundException(t('common.systemSettings.notFound', 'Setting not found'));
    }
    if (setting.isSystem) {
      throw new BadRequestException(
        t('common.systemSettings.systemImmutable', 'A system setting cannot be deleted'),
      );
    }
    await this.prisma.systemSetting.delete({ where: { key } });
  }
}
