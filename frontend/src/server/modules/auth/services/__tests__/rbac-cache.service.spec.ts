import { ConfigService } from '@/server/config';
import { RbacCacheService } from '@/server/modules/auth/services/rbac-cache.service';
import { RequestUser } from '@/server/common/authz/types';
import { UserType } from '@prisma/client';

const user = (id: string): RequestUser => ({
  id,
  email: `${id}@x.com`,
  type: UserType.MEMBER,
  tenantId: null,
  isActive: true,
  isEmailVerified: true,
  mustChangePassword: false,
  roles: [],
  permissions: [],
  rank: 10,
});

const build = (ttlMs: number) =>
  new RbacCacheService({ get: () => ttlMs } as unknown as ConfigService);

describe('RbacCacheService', () => {
  it('is disabled when ttl is 0 (default) — never caches', () => {
    const cache = build(0);
    expect(cache.enabled).toBe(false);
    cache.set('a', user('a'));
    expect(cache.get('a')).toBeUndefined();
  });

  it('caches and returns within the TTL when enabled', () => {
    const cache = build(60000);
    expect(cache.enabled).toBe(true);
    cache.set('a', user('a'));
    expect(cache.get('a')?.id).toBe('a');
  });

  it('expires entries past the TTL', () => {
    const cache = build(10);
    cache.set('a', user('a'));
    const now = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(now + 50);
    expect(cache.get('a')).toBeUndefined();
    (Date.now as jest.Mock).mockRestore();
  });

  it('invalidate and clear drop entries', () => {
    const cache = build(60000);
    cache.set('a', user('a'));
    cache.set('b', user('b'));
    cache.invalidate('a');
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('b')?.id).toBe('b');
    cache.clear();
    expect(cache.get('b')).toBeUndefined();
  });
});
