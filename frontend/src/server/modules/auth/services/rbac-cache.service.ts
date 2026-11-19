import { Injectable } from '@/server/core/nest';
import { ConfigService } from '@/server/config';
import { RequestUser } from '@/server/common/authz/types';

/**
 * Optional short-TTL cache for the resolved RBAC graph (RequestUser).
 *
 * Disabled by default (security.rbacCacheTtlMs = 0), which preserves the
 * "revocation is immediate" guarantee. When enabled, it removes the deep
 * per-request account→roles→permissions query on the hot path, at the cost of
 * up to `ttlMs` of staleness. In-process only: in a multi-instance deployment,
 * a role change can take up to `ttlMs` to propagate across instances.
 */
@Injectable()
export class RbacCacheService {
  private readonly ttlMs: number;
  private readonly store = new Map<string, { user: RequestUser; expiresAt: number }>();

  constructor(configService: ConfigService) {
    this.ttlMs = configService.get<number>('security.rbacCacheTtlMs', 0);
  }

  get enabled(): boolean {
    return this.ttlMs > 0;
  }

  get(userId: string): RequestUser | undefined {
    if (!this.enabled) return undefined;
    const hit = this.store.get(userId);
    if (!hit) return undefined;
    if (hit.expiresAt <= Date.now()) {
      this.store.delete(userId);
      return undefined;
    }
    return hit.user;
  }

  set(userId: string, user: RequestUser): void {
    if (!this.enabled) return;
    this.store.set(userId, { user, expiresAt: Date.now() + this.ttlMs });
  }

  invalidate(userId: string): void {
    this.store.delete(userId);
  }

  clear(): void {
    this.store.clear();
  }
}
