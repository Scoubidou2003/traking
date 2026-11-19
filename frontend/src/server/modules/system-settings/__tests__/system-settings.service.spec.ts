import 'reflect-metadata';
import { SettingValueType } from '@prisma/client';
import { SystemSettingsService } from '@/server/modules/system-settings/system-settings.service';
import {
  BadRequestException,
  NotFoundException,
} from '@/server/http/exceptions';

describe('SystemSettingsService', () => {
  const systemSetting = {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    upsert: jest.fn(),
    delete: jest.fn(),
  };
  const prisma = { systemSetting } as never;
  let service: SystemSettingsService;

  const row = (over: Record<string, unknown> = {}) => ({
    id: 's1',
    key: 'platform.name',
    value: 'Acme',
    valueType: SettingValueType.STRING,
    description: null,
    isSecret: false,
    isSystem: false,
    updatedBy: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...over,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    service = new SystemSettingsService(prisma);
  });

  describe('secret redaction', () => {
    it('blanks a secret value for a caller who cannot manage', async () => {
      systemSetting.findMany.mockResolvedValue([row({ isSecret: true, value: 'https://hook' })]);
      const [setting] = await service.list(false);
      expect(setting.value).toBeNull();
    });

    it('returns a secret value to a caller who can manage', async () => {
      systemSetting.findMany.mockResolvedValue([row({ isSecret: true, value: 'https://hook' })]);
      const [setting] = await service.list(true);
      expect(setting.value).toBe('https://hook');
    });

    it('never blanks a non-secret value', async () => {
      systemSetting.findMany.mockResolvedValue([row({ value: 'Acme' })]);
      const [setting] = await service.list(false);
      expect(setting.value).toBe('Acme');
    });
  });

  describe('findByKey', () => {
    it('throws when the key does not exist', async () => {
      systemSetting.findUnique.mockResolvedValue(null);
      await expect(service.findByKey('nope', true)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('valueType enforcement', () => {
    const cases: Array<[SettingValueType, unknown, boolean]> = [
      [SettingValueType.STRING, 'text', true],
      [SettingValueType.STRING, 42, false],
      [SettingValueType.NUMBER, 42, true],
      [SettingValueType.NUMBER, '42', false],
      [SettingValueType.NUMBER, NaN, false],
      [SettingValueType.BOOLEAN, true, true],
      [SettingValueType.BOOLEAN, 'true', false],
      [SettingValueType.JSON, { a: 1 }, true],
      [SettingValueType.JSON, [1, 2], true],
    ];

    it.each(cases)('%s given %p -> %s', async (valueType, value, shouldPass) => {
      systemSetting.findUnique.mockResolvedValue(null);
      systemSetting.upsert.mockResolvedValue(row({ value, valueType }));
      const call = service.upsert({ key: 'a.b', value, valueType }, 'actor');
      if (shouldPass) {
        await expect(call).resolves.toBeDefined();
      } else {
        await expect(call).rejects.toBeInstanceOf(BadRequestException);
        expect(systemSetting.upsert).not.toHaveBeenCalled();
      }
    });

    it('validates against the stored type when none is supplied', async () => {
      systemSetting.findUnique.mockResolvedValue(row({ valueType: SettingValueType.NUMBER }));
      await expect(service.upsert({ key: 'a.b', value: 'nope' }, 'actor')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe('upsert', () => {
    it('does not reset metadata when only the value is supplied', async () => {
      systemSetting.findUnique.mockResolvedValue(row({ valueType: SettingValueType.STRING }));
      systemSetting.upsert.mockResolvedValue(row());
      await service.upsert({ key: 'platform.name', value: 'New' }, 'actor');

      const { update } = systemSetting.upsert.mock.calls[0][0];
      expect(update).toEqual({ value: 'New', updatedBy: 'actor' });
      expect(update).not.toHaveProperty('description');
      expect(update).not.toHaveProperty('isSecret');
    });

    it('records the actor', async () => {
      systemSetting.findUnique.mockResolvedValue(null);
      systemSetting.upsert.mockResolvedValue(row());
      await service.upsert({ key: 'a.b', value: 'x' }, 'actor-1');
      expect(systemSetting.upsert.mock.calls[0][0].create.updatedBy).toBe('actor-1');
    });
  });

  describe('remove', () => {
    it('refuses to delete a seeded system setting', async () => {
      systemSetting.findUnique.mockResolvedValue(row({ isSystem: true }));
      await expect(service.remove('platform.name')).rejects.toBeInstanceOf(BadRequestException);
      expect(systemSetting.delete).not.toHaveBeenCalled();
    });

    it('deletes a non-system setting', async () => {
      systemSetting.findUnique.mockResolvedValue(row({ isSystem: false }));
      systemSetting.delete.mockResolvedValue(row());
      await service.remove('billing.enabled');
      expect(systemSetting.delete).toHaveBeenCalledWith({ where: { key: 'billing.enabled' } });
    });

    it('throws when the key does not exist', async () => {
      systemSetting.findUnique.mockResolvedValue(null);
      await expect(service.remove('nope')).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
