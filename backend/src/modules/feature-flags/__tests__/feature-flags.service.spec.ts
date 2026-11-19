import 'reflect-metadata';
import { Test, TestingModule } from '@nestjs/testing';
import { FeatureFlagsService } from '../feature-flags.service';
import { PrismaService } from '../../database/prisma.service';
import { LoggerService } from '../../../common/logging/logger.service';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '../../../common/exceptions/custom-exceptions';

describe('FeatureFlagsService', () => {
  let module: TestingModule;
  let service: FeatureFlagsService;

  const mockPrisma = {
    featureFlag: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    featureFlagOverride: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      upsert: jest.fn(),
      delete: jest.fn(),
      count: jest.fn(),
    },
    user: { findFirst: jest.fn() },
    $transaction: jest.fn(),
  };
  const mockLogger = { log: jest.fn(), error: jest.fn(), warn: jest.fn() };

  beforeEach(async () => {
    module = await Test.createTestingModule({
      providers: [
        FeatureFlagsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: LoggerService, useValue: mockLogger },
      ],
    }).compile();
    service = module.get(FeatureFlagsService);
  });

  afterEach(async () => {
    if (module) await module.close();
    jest.clearAllMocks();
  });

  it('is defined', () => {
    expect(service).toBeDefined();
  });

  describe('resolveForUser', () => {
    it('merges global defaults with the account overrides through the evaluator', async () => {
      mockPrisma.featureFlag.findMany.mockResolvedValue([
        { key: 'beta', enabled: false },
        { key: 'beta.new-dashboard', enabled: true },
      ]);
      mockPrisma.featureFlagOverride.findMany.mockResolvedValue([
        { enabled: true, flag: { key: 'beta' } },
      ]);

      const result = await service.resolveForUser('acc-1');

      expect(result).toEqual({ beta: true, 'beta.new-dashboard': true });
      expect(mockPrisma.featureFlagOverride.findMany).toHaveBeenCalledWith({
        where: { userId: 'acc-1' },
        select: { enabled: true, flag: { select: { key: true } } },
      });
    });
  });

  describe('isEnabled', () => {
    it('returns the resolved value for the requested key', async () => {
      mockPrisma.featureFlag.findMany.mockResolvedValue([{ key: 'beta', enabled: true }]);
      mockPrisma.featureFlagOverride.findMany.mockResolvedValue([]);
      await expect(service.isEnabled('acc-1', 'beta')).resolves.toBe(true);
    });

    it('returns false for an unknown key (fail-safe)', async () => {
      mockPrisma.featureFlag.findMany.mockResolvedValue([{ key: 'beta', enabled: true }]);
      mockPrisma.featureFlagOverride.findMany.mockResolvedValue([]);
      await expect(service.isEnabled('acc-1', 'ghost')).resolves.toBe(false);
    });
  });

  describe('createFlag', () => {
    it('creates a flag when the key is free', async () => {
      mockPrisma.featureFlag.findUnique.mockResolvedValue(null);
      mockPrisma.featureFlag.create.mockResolvedValue({ id: 'f1' });
      await service.createFlag({ key: 'beta.x', enabled: true } as never, 'actor-1');
      expect(mockPrisma.featureFlag.create).toHaveBeenCalledWith({
        data: {
          key: 'beta.x',
          description: undefined,
          enabled: true,
          createdBy: 'actor-1',
          updatedBy: 'actor-1',
        },
      });
    });

    it('rejects a duplicate key', async () => {
      mockPrisma.featureFlag.findUnique.mockResolvedValue({ id: 'existing' });
      await expect(service.createFlag({ key: 'beta' } as never, 'a')).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(mockPrisma.featureFlag.create).not.toHaveBeenCalled();
    });
  });

  describe('deleteFlag', () => {
    it('deletes a non-system flag', async () => {
      mockPrisma.featureFlag.findUnique.mockResolvedValue({
        id: 'f1',
        key: 'beta.x',
        isSystem: false,
      });
      mockPrisma.featureFlag.delete.mockResolvedValue({});
      await service.deleteFlag('beta.x');
      expect(mockPrisma.featureFlag.delete).toHaveBeenCalledWith({ where: { key: 'beta.x' } });
    });

    it('refuses to delete a system flag', async () => {
      mockPrisma.featureFlag.findUnique.mockResolvedValue({
        id: 'f1',
        key: 'beta',
        isSystem: true,
      });
      await expect(service.deleteFlag('beta')).rejects.toBeInstanceOf(ForbiddenException);
      expect(mockPrisma.featureFlag.delete).not.toHaveBeenCalled();
    });

    it('throws when the flag is missing', async () => {
      mockPrisma.featureFlag.findUnique.mockResolvedValue(null);
      await expect(service.deleteFlag('nope')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('setOverride', () => {
    it('upserts the override for an existing account', async () => {
      mockPrisma.featureFlag.findUnique.mockResolvedValue({ id: 'f1', key: 'beta' });
      mockPrisma.user.findFirst.mockResolvedValue({ id: 'acc-1' });
      mockPrisma.featureFlagOverride.upsert.mockResolvedValue({ id: 'o1' });

      await service.setOverride('beta', { userId: 'acc-1', enabled: true }, 'actor-1');

      expect(mockPrisma.featureFlagOverride.upsert).toHaveBeenCalledWith({
        where: { flagId_userId: { flagId: 'f1', userId: 'acc-1' } },
        create: { flagId: 'f1', userId: 'acc-1', enabled: true, createdBy: 'actor-1' },
        update: { enabled: true },
      });
    });

    it('rejects an override for a missing account', async () => {
      mockPrisma.featureFlag.findUnique.mockResolvedValue({ id: 'f1', key: 'beta' });
      mockPrisma.user.findFirst.mockResolvedValue(null);
      await expect(
        service.setOverride('beta', { userId: 'ghost', enabled: true }, 'a'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(mockPrisma.featureFlagOverride.upsert).not.toHaveBeenCalled();
    });
  });
});
