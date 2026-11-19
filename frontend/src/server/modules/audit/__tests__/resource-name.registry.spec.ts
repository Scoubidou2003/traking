import 'reflect-metadata';
import { ResourceNameRegistry } from '@/server/modules/audit/resource-name.registry';

describe('ResourceNameRegistry', () => {
  const prisma = {
    user: { findUnique: jest.fn() },
    role: { findUnique: jest.fn() },
    permission: { findUnique: jest.fn() },
    tenant: { findUnique: jest.fn() },
    featureFlag: { findUnique: jest.fn() },
    systemSetting: { findUnique: jest.fn() },
  } as never;

  const userFindUnique = (prisma as unknown as { user: { findUnique: jest.Mock } }).user.findUnique;
  const roleFindUnique = (prisma as unknown as { role: { findUnique: jest.Mock } }).role.findUnique;

  let registry: ResourceNameRegistry;

  beforeEach(() => {
    jest.clearAllMocks();
    registry = new ResourceNameRegistry(prisma);
  });

  describe('built-ins', () => {
    it('resolves a user to its email', async () => {
      userFindUnique.mockResolvedValue({ email: 'a@b.com' });
      await expect(registry.resolve('users', 'u1')).resolves.toBe('a@b.com');
    });

    it('registers both the route spelling and the @Audit label', async () => {
      userFindUnique.mockResolvedValue({ email: 'a@b.com' });
      // 'users' comes from the route, 'account' from the existing decorator.
      await expect(registry.resolve('users', 'u1')).resolves.toBe('a@b.com');
      await expect(registry.resolve('account', 'u1')).resolves.toBe('a@b.com');
    });

    it('covers every core resource', () => {
      expect(registry.registered).toEqual(
        expect.arrayContaining([
          'account',
          'users',
          'role',
          'roles',
          'permission',
          'permissions',
          'tenant',
          'tenants',
          'features',
          'system-settings',
        ]),
      );
    });
  });

  describe('resolution rules', () => {
    it('returns null for an unregistered resource rather than throwing', async () => {
      await expect(registry.resolve('invoices', 'i1')).resolves.toBeNull();
    });

    it('returns null when the id is missing', async () => {
      await expect(registry.resolve('users', undefined)).resolves.toBeNull();
    });

    it('returns null when the row no longer exists', async () => {
      roleFindUnique.mockResolvedValue(null);
      await expect(registry.resolve('roles', 'gone')).resolves.toBeNull();
    });

    it('swallows a resolver failure — a lookup must not block the audit write', async () => {
      roleFindUnique.mockRejectedValue(new Error('db down'));
      await expect(registry.resolve('roles', 'r1')).resolves.toBeNull();
    });
  });

  describe('extension', () => {
    it('lets a new module register its own resource', async () => {
      registry.register('invoices', async (id) => `INV-${id}`);
      await expect(registry.resolve('invoices', '42')).resolves.toBe('INV-42');
    });

    it('replaces an existing resolver on re-registration', async () => {
      registry.register('invoices', async () => 'first');
      registry.register('invoices', async () => 'second');
      await expect(registry.resolve('invoices', '1')).resolves.toBe('second');
    });

    it('registers aliases in one call', async () => {
      registry.registerAliases(['invoice', 'invoices'], async (id) => `INV-${id}`);
      await expect(registry.resolve('invoice', '1')).resolves.toBe('INV-1');
      await expect(registry.resolve('invoices', '1')).resolves.toBe('INV-1');
    });
  });
});
