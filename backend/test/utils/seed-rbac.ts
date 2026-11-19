import { PrismaClient } from '@prisma/client';
import { SYSTEM_PERMISSIONS, SYSTEM_ROLES } from './rbac-catalogue';
import { ALL_LOGISTICS_ROLES, LOGISTICS_PERMISSIONS } from '../../src/common/authz/logistics-rbac';

/**
 * Idempotently seed the system permissions + roles into the test database.
 * Safe to call repeatedly; `resetData` preserves these rows between specs so in
 * practice this runs once via the jest globalSetup.
 *
 * Accepts any PrismaClient-shaped object (the e2e PrismaService or a bare
 * client used by globalSetup).
 */
export async function seedRbac(prisma: PrismaClient): Promise<void> {
  for (const p of [...SYSTEM_PERMISSIONS, ...LOGISTICS_PERMISSIONS]) {
    await prisma.permission.upsert({
      where: { name: p.name },
      create: { ...p, isSystem: true },
      update: {
        resource: p.resource,
        action: p.action,
        description: p.description,
        isSystem: true,
      },
    });
  }

  for (const r of [...SYSTEM_ROLES, ...ALL_LOGISTICS_ROLES]) {
    const role = await prisma.role.upsert({
      where: { name: r.name },
      create: {
        name: r.name,
        description: r.description,
        rank: r.rank,
        isSystem: true,
        createdBy: 'test',
      },
      update: { description: r.description, rank: r.rank, isSystem: true },
    });

    const permissions = await prisma.permission.findMany({
      where: { name: { in: r.permissions } },
      select: { id: true },
    });

    // Detach permissions no longer in the role's catalogue (keeps SUPER_ADMIN
    // free of control-plane perms so the SYSTEM/tenant boundary holds in tests).
    await prisma.rolePermission.deleteMany({
      where: { roleId: role.id, permissionId: { notIn: permissions.map((p) => p.id) } },
    });

    for (const permission of permissions) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } },
        create: { roleId: role.id, permissionId: permission.id },
        update: {},
      });
    }
  }
}
