import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

/** Resolves a human-readable label for one audited resource. */
export type ResourceNameResolver = (resourceId: string) => Promise<string | null>;

/**
 * Maps a `resource` string to a resolver that turns its id into a label.
 *
 * The label is snapshotted onto the audit row at write time, so the trail still
 * reads correctly after the referenced row is renamed or deleted.
 *
 * Both the route-derived resource (`users`, from `/users/:id`) and any explicit
 * `@Audit({ resource })` override are looked up here, which is why the built-in
 * entries register both spellings.
 *
 * A new module registers its own from `onModuleInit`:
 *
 *   constructor(private readonly names: ResourceNameRegistry, ...) {}
 *   onModuleInit() {
 *     this.names.register('invoices', async id =>
 *       (await this.prisma.invoice.findUnique({ where: { id }, select: { reference: true } }))
 *         ?.reference ?? null);
 *   }
 *
 * An unregistered resource simply yields a null name — the trail keeps the id,
 * which remains the source of truth.
 */
@Injectable()
export class ResourceNameRegistry {
  private readonly resolvers = new Map<string, ResourceNameResolver>();

  constructor(private readonly prisma: PrismaService) {
    this.registerBuiltins();
  }

  /** Register a resolver. Re-registering a key replaces it. */
  register(resource: string, resolver: ResourceNameResolver): void {
    this.resolvers.set(resource, resolver);
  }

  /** Register the same resolver under several spellings of a resource. */
  registerAliases(resources: readonly string[], resolver: ResourceNameResolver): void {
    for (const resource of resources) this.register(resource, resolver);
  }

  /**
   * Resolve the label, or null when the resource is unregistered, the id is
   * missing, or the row no longer exists. Never throws — a failed lookup must
   * not block the audit write.
   */
  async resolve(resource?: string, resourceId?: string): Promise<string | null> {
    if (!resource || !resourceId) return null;
    const resolver = this.resolvers.get(resource);
    if (!resolver) return null;
    try {
      return await resolver(resourceId);
    } catch {
      return null;
    }
  }

  /** Resources with a registered resolver — useful in tests and diagnostics. */
  get registered(): string[] {
    return [...this.resolvers.keys()].sort();
  }

  /**
   * Core resources. Each is registered under the explicit `@Audit` label and
   * under the path segment the route derivation produces, so both spellings
   * resolve.
   */
  private registerBuiltins(): void {
    this.registerAliases(['account', 'accounts', 'user', 'users'], async (id) => {
      const user = await this.prisma.user.findUnique({ where: { id }, select: { email: true } });
      return user?.email ?? null;
    });

    this.registerAliases(['role', 'roles'], async (id) => {
      const role = await this.prisma.role.findUnique({ where: { id }, select: { name: true } });
      return role?.name ?? null;
    });

    this.registerAliases(['permission', 'permissions'], async (id) => {
      const permission = await this.prisma.permission.findUnique({
        where: { id },
        select: { name: true },
      });
      return permission?.name ?? null;
    });

    this.registerAliases(['tenant', 'tenants'], async (id) => {
      const tenant = await this.prisma.tenant.findUnique({ where: { id }, select: { name: true } });
      return tenant?.name ?? null;
    });

    // Keyed by `key`, not id — the route is /features/definitions/:key.
    this.registerAliases(['feature-flag', 'features'], async (key) => {
      const flag = await this.prisma.featureFlag.findUnique({
        where: { key },
        select: { key: true },
      });
      return flag?.key ?? null;
    });

    this.registerAliases(['system-setting', 'system-settings'], async (key) => {
      const setting = await this.prisma.systemSetting.findUnique({
        where: { key },
        select: { key: true },
      });
      return setting?.key ?? null;
    });
  }
}
