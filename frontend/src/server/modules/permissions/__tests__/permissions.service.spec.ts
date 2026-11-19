import 'reflect-metadata';
import { Test, TestingModule } from '@/server/core/testing';
import { PermissionsService } from '@/server/modules/permissions/permissions.service';
import { PrismaService } from '@/server/db/prisma';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@/server/http/exceptions';

describe('PermissionsService', () => {
  let module: TestingModule;
  let service: PermissionsService;

  const mockPrisma = {
    permission: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
      count: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  beforeEach(async () => {
    module = await Test.createTestingModule({
      providers: [PermissionsService, { provide: PrismaService, useValue: mockPrisma }],
    }).compile();

    service = module.get<PermissionsService>(PermissionsService);
  });

  afterEach(async () => {
    if (module) await module.close();
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('list', () => {
    it('returns a paginated page of permissions', async () => {
      const perms = [{ id: 'p1' }];
      mockPrisma.$transaction.mockResolvedValueOnce([perms, 1]);

      const result = await service.list({ page: 1, limit: 20 });

      expect(result).toEqual({ data: perms, total: 1, page: 1, limit: 20 });
    });
  });

  describe('findOne', () => {
    it('returns the permission when found', async () => {
      const p = { id: 'p1' };
      mockPrisma.permission.findUnique.mockResolvedValue(p);
      await expect(service.findOne('p1')).resolves.toBe(p);
      expect(mockPrisma.permission.findUnique).toHaveBeenCalledWith({ where: { id: 'p1' } });
    });

    it('throws NotFoundException when missing', async () => {
      mockPrisma.permission.findUnique.mockResolvedValue(null);
      await expect(service.findOne('p1')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('create', () => {
    it('creates a new permission', async () => {
      mockPrisma.permission.findUnique.mockResolvedValue(null);
      const created = { id: 'p1', name: 'posts:read' };
      mockPrisma.permission.create.mockResolvedValue(created);

      const result = await service.create({
        name: 'posts:read',
        resource: 'posts',
        action: 'read',
        description: 'd',
      } as any);

      expect(result).toBe(created);
      expect(mockPrisma.permission.create).toHaveBeenCalledWith({
        data: { name: 'posts:read', resource: 'posts', action: 'read', description: 'd' },
      });
    });

    it('throws ConflictException on duplicate name', async () => {
      mockPrisma.permission.findUnique.mockResolvedValue({ id: 'existing' });
      await expect(service.create({ name: 'dup' } as any)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(mockPrisma.permission.create).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('deletes a non-system permission', async () => {
      mockPrisma.permission.findUnique.mockResolvedValue({ id: 'p1', isSystem: false });
      mockPrisma.permission.delete.mockResolvedValue({});

      await service.remove('p1');

      expect(mockPrisma.permission.delete).toHaveBeenCalledWith({ where: { id: 'p1' } });
    });

    it('throws NotFoundException when missing', async () => {
      mockPrisma.permission.findUnique.mockResolvedValue(null);
      await expect(service.remove('p1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses to delete a system permission', async () => {
      mockPrisma.permission.findUnique.mockResolvedValue({ id: 'p1', isSystem: true });
      await expect(service.remove('p1')).rejects.toBeInstanceOf(ForbiddenException);
      expect(mockPrisma.permission.delete).not.toHaveBeenCalled();
    });
  });
});
