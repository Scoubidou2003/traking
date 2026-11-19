import 'reflect-metadata';
import { Test, TestingModule } from '@nestjs/testing';
import { RolesService } from '../roles.service';
import { PrismaService } from '../../database/prisma.service';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '../../../common/exceptions/custom-exceptions';

describe('RolesService', () => {
  let module: TestingModule;
  let service: RolesService;

  const txMock = {
    role: { create: jest.fn() },
    rolePermission: { createMany: jest.fn(), deleteMany: jest.fn() },
  };

  const actor = {
    id: 'actor1',
    permissions: ['a:read', 'b:read', 'roles:create'],
    rank: 90,
  } as any;

  const mockPrisma = {
    role: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
    rolePermission: {
      createMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    permission: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    // callback form
    $transaction: jest.fn(async (cb: (tx: typeof txMock) => unknown) => cb(txMock)),
  };

  beforeEach(async () => {
    module = await Test.createTestingModule({
      providers: [RolesService, { provide: PrismaService, useValue: mockPrisma }],
    }).compile();

    service = module.get<RolesService>(RolesService);
  });

  afterEach(async () => {
    if (module) await module.close();
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('list', () => {
    it('returns a paginated page of non-deleted roles', async () => {
      const roles = [{ id: 'r1' }];
      mockPrisma.$transaction.mockResolvedValueOnce([roles, 1]);

      const result = await service.list({ page: 1, limit: 20 });

      expect(result).toEqual({ data: roles, total: 1, page: 1, limit: 20 });
    });
  });

  describe('findOne', () => {
    it('returns a role when found', async () => {
      const role = { id: 'r1' };
      mockPrisma.role.findFirst.mockResolvedValue(role);
      await expect(service.findOne('r1')).resolves.toBe(role);
    });

    it('throws NotFoundException when missing', async () => {
      mockPrisma.role.findFirst.mockResolvedValue(null);
      await expect(service.findOne('r1')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('create', () => {
    it('creates a role with permissions and returns the reloaded entity', async () => {
      mockPrisma.permission.count.mockResolvedValue(2);
      mockPrisma.permission.findMany.mockResolvedValue([{ name: 'a:read' }, { name: 'b:read' }]);
      mockPrisma.role.findUnique.mockResolvedValue(null);
      txMock.role.create.mockResolvedValue({ id: 'new' });
      txMock.rolePermission.createMany.mockResolvedValue({ count: 2 });
      mockPrisma.role.findFirst.mockResolvedValue({ id: 'new' });

      const result = await service.create(
        { name: 'Editor', description: 'd', permissionIds: ['p1', 'p2'] } as any,
        actor,
      );

      expect(result).toEqual({ id: 'new' });
      expect(txMock.role.create).toHaveBeenCalledWith({
        data: { name: 'Editor', description: 'd', createdBy: 'actor1' },
      });
      expect(txMock.rolePermission.createMany).toHaveBeenCalledWith({
        data: [
          { roleId: 'new', permissionId: 'p1' },
          { roleId: 'new', permissionId: 'p2' },
        ],
      });
    });

    it('throws BadRequestException when permissions do not all exist', async () => {
      mockPrisma.permission.count.mockResolvedValue(1);
      await expect(
        service.create({ name: 'X', permissionIds: ['p1', 'p2'] } as any, 'actor1'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws ConflictException on duplicate name', async () => {
      mockPrisma.role.findUnique.mockResolvedValue({ id: 'existing' });
      await expect(service.create({ name: 'Dup' } as any, 'actor1')).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('update', () => {
    it('updates a non-system role', async () => {
      mockPrisma.role.findFirst.mockResolvedValueOnce({ id: 'r1', isSystem: false, name: 'Old' });
      mockPrisma.role.findUnique.mockResolvedValue(null);
      mockPrisma.role.update.mockResolvedValue({});
      mockPrisma.role.findFirst.mockResolvedValueOnce({ id: 'r1' });

      const result = await service.update('r1', { name: 'New', description: 'x' } as any);

      expect(result).toEqual({ id: 'r1' });
      expect(mockPrisma.role.update).toHaveBeenCalledWith({
        where: { id: 'r1' },
        data: { name: 'New', description: 'x' },
      });
    });

    it('throws NotFoundException when role missing', async () => {
      mockPrisma.role.findFirst.mockResolvedValue(null);
      await expect(service.update('r1', { name: 'X' } as any)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('refuses to modify a system role', async () => {
      mockPrisma.role.findFirst.mockResolvedValue({ id: 'r1', isSystem: true, name: 'Sys' });
      await expect(service.update('r1', { name: 'X' } as any)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('throws ConflictException when renaming to a taken name', async () => {
      mockPrisma.role.findFirst.mockResolvedValue({ id: 'r1', isSystem: false, name: 'Old' });
      mockPrisma.role.findUnique.mockResolvedValue({ id: 'other' });
      await expect(service.update('r1', { name: 'Taken' } as any)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('remove', () => {
    it('soft-deletes a non-system role', async () => {
      mockPrisma.role.findFirst.mockResolvedValue({ id: 'r1', isSystem: false });
      mockPrisma.role.update.mockResolvedValue({});

      await service.remove('r1');

      expect(mockPrisma.role.update).toHaveBeenCalledWith({
        where: { id: 'r1' },
        data: { deletedAt: expect.any(Date) },
      });
    });

    it('throws NotFoundException when role missing', async () => {
      mockPrisma.role.findFirst.mockResolvedValue(null);
      await expect(service.remove('r1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses to delete a system role', async () => {
      mockPrisma.role.findFirst.mockResolvedValue({ id: 'r1', isSystem: true });
      await expect(service.remove('r1')).rejects.toBeInstanceOf(ForbiddenException);
      expect(mockPrisma.role.update).not.toHaveBeenCalled();
    });
  });

  describe('privilege escalation', () => {
    it('refuses to create a role carrying a permission the actor does not hold', async () => {
      mockPrisma.permission.count.mockResolvedValue(1);
      mockPrisma.permission.findMany.mockResolvedValue([{ name: 'tenants:manage' }]);
      await expect(
        service.create({ name: 'Sneaky', permissionIds: ['p9'] } as any, actor),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(txMock.role.create).not.toHaveBeenCalled();
    });

    it('refuses to add such a permission to an existing role', async () => {
      mockPrisma.role.findFirst.mockResolvedValueOnce({ id: 'r1', isSystem: false });
      mockPrisma.permission.count.mockResolvedValue(1);
      mockPrisma.permission.findMany.mockResolvedValue([{ name: 'system:settings:manage' }]);
      await expect(
        service.setPermissions('r1', { permissionIds: ['p9'] } as any, actor),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(txMock.rolePermission.deleteMany).not.toHaveBeenCalled();
    });
  });

  describe('setPermissions', () => {
    it('replaces permissions for a non-system role', async () => {
      mockPrisma.role.findFirst.mockResolvedValueOnce({ id: 'r1', isSystem: false });
      mockPrisma.permission.count.mockResolvedValue(2);
      mockPrisma.permission.findMany.mockResolvedValue([{ name: 'a:read' }, { name: 'b:read' }]);
      txMock.rolePermission.deleteMany.mockResolvedValue({ count: 1 });
      txMock.rolePermission.createMany.mockResolvedValue({ count: 2 });
      mockPrisma.role.findFirst.mockResolvedValueOnce({ id: 'r1' });

      const result = await service.setPermissions(
        'r1',
        { permissionIds: ['p1', 'p2'] } as any,
        actor,
      );

      expect(result).toEqual({ id: 'r1' });
      expect(txMock.rolePermission.deleteMany).toHaveBeenCalledWith({ where: { roleId: 'r1' } });
      expect(txMock.rolePermission.createMany).toHaveBeenCalledWith({
        data: [
          { roleId: 'r1', permissionId: 'p1' },
          { roleId: 'r1', permissionId: 'p2' },
        ],
      });
    });

    it('throws NotFoundException when role missing', async () => {
      mockPrisma.role.findFirst.mockResolvedValue(null);
      await expect(
        service.setPermissions('r1', { permissionIds: [] } as any, actor),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses on a system role', async () => {
      mockPrisma.role.findFirst.mockResolvedValue({ id: 'r1', isSystem: true });
      await expect(
        service.setPermissions('r1', { permissionIds: [] } as any, actor),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });
});
