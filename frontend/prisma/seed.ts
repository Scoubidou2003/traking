/**
 * Database seed
 * -------------
 * Idempotent: re-run as often as you like.
 *
 * Seeds:
 *  - System permissions  (resource:action)
 *  - System roles        (SUPER_ADMIN, ADMIN, USER) with their permission grants
 *  - One SUPER_ADMIN and one SYSTEM_ADMIN account on first run. Emails and
 *    passwords come from env vars when set, otherwise from the shared base
 *    defaults in src/common/constants/default-admins.ts:
 *        INITIAL_SUPER_ADMIN_EMAIL   / INITIAL_SUPER_ADMIN_PASSWORD
 *        INITIAL_SYSTEM_ADMIN_EMAIL  / INITIAL_SYSTEM_ADMIN_PASSWORD
 *    Both seeded accounts are created with isEmailVerified=true and
 *    mustChangePassword=true — the operator must change the password (and may
 *    personalise the still-default email) on first login.
 */
import { PrismaClient, Prisma, SettingValueType, UserType } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import * as bcrypt from 'bcryptjs';
import * as dotenv from 'dotenv';
import {
  DEFAULT_SUPER_ADMIN_EMAIL,
  DEFAULT_SYSTEM_ADMIN_EMAIL,
  generateInitialPassword,
} from '../src/server/common/constants/default-admins';
import {
  ALL_LOGISTICS_ROLES,
  LOGISTICS_PERMISSIONS,
} from '../src/server/common/authz/logistics-rbac';
import { CONTROL_PLANE_PERMISSIONS } from '../src/server/common/authz/roles';

// Same precedence as Next.js: .env.local wins over .env.
dotenv.config({ path: ['.env.local', '.env'] });

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

// ---------------------------------------------------------------------------
// Permission catalogue
// ---------------------------------------------------------------------------
// Naming: <resource>:<action> — :own suffix marks own-resource scope (paired
// with @CheckOwnership on the route).
const SYSTEM_PERMISSIONS: Array<{
  name: string;
  resource: string;
  action: string;
  description: string;
}> = [
  // Users (super admin / admin) — full user management
  { name: 'users:read', resource: 'users', action: 'read', description: 'List/read any account' },
  {
    name: 'users:create',
    resource: 'users',
    action: 'create',
    description: 'Create accounts (users or admins)',
  },
  { name: 'users:update', resource: 'users', action: 'update', description: 'Update any account' },
  {
    name: 'users:disable',
    resource: 'users',
    action: 'disable',
    description: 'Disable or re-enable accounts',
  },
  { name: 'users:delete', resource: 'users', action: 'delete', description: 'Delete accounts' },

  // Roles (super admin)
  { name: 'roles:read', resource: 'roles', action: 'read', description: 'List/read roles' },
  { name: 'roles:create', resource: 'roles', action: 'create', description: 'Create roles' },
  {
    name: 'roles:update',
    resource: 'roles',
    action: 'update',
    description: 'Update non-system roles',
  },
  {
    name: 'roles:delete',
    resource: 'roles',
    action: 'delete',
    description: 'Delete non-system roles',
  },
  {
    name: 'roles:assign',
    resource: 'roles',
    action: 'assign',
    description: 'Grant/revoke roles on accounts',
  },

  // Permissions (super admin)
  {
    name: 'permissions:read',
    resource: 'permissions',
    action: 'read',
    description: 'List/read permissions',
  },
  {
    name: 'permissions:create',
    resource: 'permissions',
    action: 'create',
    description: 'Create non-system permissions',
  },
  {
    name: 'permissions:delete',
    resource: 'permissions',
    action: 'delete',
    description: 'Delete non-system permissions',
  },
  {
    name: 'permissions:assign',
    resource: 'permissions',
    action: 'assign',
    description: 'Attach/detach permissions on roles',
  },

  // Profile (any signed-in user, scoped via :own + @CheckOwnership)
  {
    name: 'profile:read:own',
    resource: 'profile',
    action: 'read',
    description: 'Read your own profile',
  },
  {
    name: 'profile:update:own',
    resource: 'profile',
    action: 'update',
    description: 'Update your own profile',
  },

  // Files
  { name: 'files:upload', resource: 'files', action: 'upload', description: 'Upload a file' },
  { name: 'files:read:own', resource: 'files', action: 'read', description: 'Read your own files' },
  {
    name: 'files:delete:own',
    resource: 'files',
    action: 'delete',
    description: 'Delete your own files',
  },

  // Audit + application logs (admin/super-admin)
  { name: 'audit:read', resource: 'audit', action: 'read', description: 'Read the audit log' },
  { name: 'logs:read', resource: 'logs', action: 'read', description: 'Read application logs' },

  // --- Control-plane permissions (SYSTEM_ADMIN only) ----------------------
  // Feature flags / module activation
  {
    name: 'features:read',
    resource: 'features',
    action: 'read',
    description: 'List feature flags and their overrides',
  },
  {
    name: 'features:manage',
    resource: 'features',
    action: 'manage',
    description: 'Create/update/delete flags and set per-user overrides',
  },
  // Tenants
  { name: 'tenants:read', resource: 'tenants', action: 'read', description: 'List/read tenants' },
  {
    name: 'tenants:manage',
    resource: 'tenants',
    action: 'manage',
    description: 'Create/update/deactivate tenants',
  },
  // System settings
  {
    name: 'system:settings:read',
    resource: 'system',
    action: 'read',
    description: 'Read system-level settings',
  },
  {
    name: 'system:settings:manage',
    resource: 'system',
    action: 'manage',
    description: 'Change system-level settings',
  },

  // --- HexaTrace logistics domain (see src/common/authz/logistics-rbac.ts) --
  ...LOGISTICS_PERMISSIONS,
];

// Control-plane permissions belong to SYSTEM_ADMIN only — not to tenant admins
// (shared with the runtime, which ignores them on non-SYSTEM accounts).

// ---------------------------------------------------------------------------
// Role catalogue
// ---------------------------------------------------------------------------
const SYSTEM_ROLES: Array<{
  name: string;
  description: string;
  rank: number;
  permissions: string[];
}> = [
  {
    // Platform operator (control plane). Manages system-level entities only:
    // feature/module flags, tenants, system settings — plus cross-tenant read.
    name: 'SYSTEM_ADMIN',
    description: 'Platform operator — manages feature flags, tenants and system settings',
    rank: 100,
    permissions: [
      ...CONTROL_PLANE_PERMISSIONS,
      'users:read', // cross-tenant visibility (e.g. to target feature overrides)
      'audit:read',
      'logs:read',
    ],
  },
  {
    // Tenant super-admin (application plane). Full tenant access, but NOT the
    // control plane (no features/tenants/system settings).
    name: 'SUPER_ADMIN',
    description: 'Full tenant access including roles and permissions management',
    rank: 80,
    permissions: SYSTEM_PERMISSIONS.map(p => p.name).filter(
      n =>
        !CONTROL_PLANE_PERMISSIONS.includes(n) && !LOGISTICS_PERMISSIONS.some(lp => lp.name === n)
    ),
  },
  {
    name: 'ADMIN',
    description: 'Operates accounts and reads audit/logs; cannot edit RBAC structure',
    rank: 60,
    permissions: [
      'users:read',
      'users:create',
      'users:update',
      'users:disable',
      'users:delete',
      'roles:read',
      'roles:assign',
      'permissions:read',
      'audit:read',
      'logs:read',
      'profile:read:own',
      'profile:update:own',
      'files:upload',
      'files:read:own',
      'files:delete:own',
    ],
  },
  {
    name: 'USER',
    description: 'Standard end-user with self-service profile and files',
    rank: 10,
    permissions: [
      'profile:read:own',
      'profile:update:own',
      'files:upload',
      'files:read:own',
      'files:delete:own',
    ],
  },
];

// HexaTrace organization roles (ORGANIZATION_OWNER … READ_ONLY).
SYSTEM_ROLES.push(...ALL_LOGISTICS_ROLES);

// ---------------------------------------------------------------------------
// Feature-flag catalogue (module activation)
// ---------------------------------------------------------------------------
// Keys are dot-namespaced: "beta" is a module, "beta.*" are its sub-features.
// All ship OFF globally — open them to specific test users via a per-account
// override (PUT /features/definitions/:key/overrides), or flip the global
// default from the admin API. These are demo flags; add your own the same way.
const SYSTEM_FEATURE_FLAGS: Array<{
  key: string;
  description: string;
  enabled: boolean;
}> = [
  {
    key: 'beta',
    description:
      'Umbrella flag for beta features; turning it OFF disables every beta.* sub-feature',
    enabled: false,
  },
  {
    key: 'beta.new-dashboard',
    description: 'Redesigned analytics dashboard (closed beta)',
    enabled: false,
  },
  { key: 'beta.ai-assistant', description: 'AI assistant (closed beta)', enabled: false },
];

// ---------------------------------------------------------------------------
// System settings catalogue (control plane)
// ---------------------------------------------------------------------------
// Runtime configuration an operator flips without a deploy. Deployment config
// (secrets, connection strings) stays in env vars and is NOT mirrored here.
// Seeded rows are `isSystem`: editable, but not deletable.
const SYSTEM_SETTINGS: Array<{
  key: string;
  value: Prisma.InputJsonValue;
  valueType: SettingValueType;
  description: string;
}> = [
  {
    key: 'platform.name',
    value: 'HexaTrace',
    valueType: SettingValueType.STRING,
    description: 'Display name shown in the UI and in outbound email.',
  },
  {
    key: 'platform.supportEmail',
    value: 'support@example.com',
    valueType: SettingValueType.STRING,
    description: 'Address surfaced to end users for support requests.',
  },
  {
    key: 'security.session.idleTimeoutMinutes',
    value: 30,
    valueType: SettingValueType.NUMBER,
    description: 'Idle minutes before the UI prompts re-authentication.',
  },
  {
    key: 'security.password.expiryDays',
    value: 0,
    valueType: SettingValueType.NUMBER,
    description: 'Force a password rotation after N days. 0 disables expiry.',
  },
  {
    key: 'users.selfRegistrationEnabled',
    value: true,
    valueType: SettingValueType.BOOLEAN,
    description: 'Allow public sign-up via POST /auth/register.',
  },
  {
    key: 'notifications.announcement',
    value: '',
    valueType: SettingValueType.STRING,
    description: 'Banner shown to every signed-in user. Empty hides the banner.',
  },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function assertStrongPassword(password: string, label = 'password'): void {
  const rules = [
    { ok: password.length >= 10, message: 'at least 10 characters' },
    { ok: /[a-z]/.test(password), message: 'at least one lowercase letter' },
    { ok: /[A-Z]/.test(password), message: 'at least one uppercase letter' },
    { ok: /[0-9]/.test(password), message: 'at least one digit' },
    { ok: /[^A-Za-z0-9]/.test(password), message: 'at least one symbol' },
  ];
  const failures = rules.filter(r => !r.ok).map(r => r.message);
  if (failures.length > 0) {
    throw new Error(`${label} does not meet the policy: ${failures.join(', ')}`);
  }
}

// ---------------------------------------------------------------------------
// Seed steps
// ---------------------------------------------------------------------------

async function seedPermissions() {
  for (const p of SYSTEM_PERMISSIONS) {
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
}

async function seedRoles() {
  for (const r of SYSTEM_ROLES) {
    const role = await prisma.role.upsert({
      where: { name: r.name },
      create: {
        name: r.name,
        description: r.description,
        rank: r.rank,
        isSystem: true,
        createdBy: 'system',
      },
      update: { description: r.description, rank: r.rank, isSystem: true },
    });

    const permissions = await prisma.permission.findMany({
      where: { name: { in: r.permissions } },
      select: { id: true, name: true },
    });

    if (permissions.length !== r.permissions.length) {
      const found = new Set(permissions.map(p => p.name));
      const missing = r.permissions.filter(n => !found.has(n));
      throw new Error(`Permissions missing for role ${r.name}: ${missing.join(', ')}`);
    }

    // Detach permissions no longer in the role catalogue, attach the rest idempotently.
    await prisma.rolePermission.deleteMany({
      where: {
        roleId: role.id,
        permissionId: { notIn: permissions.map(p => p.id) },
      },
    });

    for (const permission of permissions) {
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId: role.id, permissionId: permission.id },
        },
        create: { roleId: role.id, permissionId: permission.id },
        update: {},
      });
    }
  }
}

async function seedSystemSettings() {
  for (const setting of SYSTEM_SETTINGS) {
    await prisma.systemSetting.upsert({
      where: { key: setting.key },
      // `value` is only set on create — re-seeding never clobbers a value an
      // operator has changed at runtime. Metadata is kept in sync.
      create: {
        key: setting.key,
        value: setting.value,
        valueType: setting.valueType,
        description: setting.description,
        isSystem: true,
        updatedBy: 'system',
      },
      update: {
        valueType: setting.valueType,
        description: setting.description,
        isSystem: true,
      },
    });
  }
}

async function seedFeatureFlags() {
  for (const f of SYSTEM_FEATURE_FLAGS) {
    await prisma.featureFlag.upsert({
      where: { key: f.key },
      // `enabled` is only set on create — re-seeding never clobbers a global
      // toggle an operator has flipped at runtime.
      create: {
        key: f.key,
        description: f.description,
        enabled: f.enabled,
        isSystem: true,
        createdBy: 'system',
        updatedBy: 'system',
      },
      update: { description: f.description, isSystem: true },
    });
  }
}

async function seedSuperAdmin() {
  const existing = await prisma.user.findFirst({
    where: {
      deletedAt: null,
      userRoles: { some: { role: { name: 'SUPER_ADMIN' } } },
    },
    select: { id: true, email: true },
  });

  if (existing) {
    return { skipped: true as const, email: existing.email };
  }

  // Fall back to the shared base defaults so a fresh checkout always gets a
  // working super-admin. Override with INITIAL_SUPER_ADMIN_EMAIL / _PASSWORD.
  const email = process.env.INITIAL_SUPER_ADMIN_EMAIL?.trim() || DEFAULT_SUPER_ADMIN_EMAIL;
  const generated = !process.env.INITIAL_SUPER_ADMIN_PASSWORD;
  const password = process.env.INITIAL_SUPER_ADMIN_PASSWORD || generateInitialPassword();

  assertStrongPassword(password, 'INITIAL_SUPER_ADMIN_PASSWORD');

  const passwordHash = await bcrypt.hash(password, parseInt(process.env.BCRYPT_ROUNDS || '12', 10));

  const superAdminRole = await prisma.role.findUniqueOrThrow({ where: { name: 'SUPER_ADMIN' } });

  await prisma.$transaction(async tx => {
    const account = await tx.user.create({
      data: {
        email,
        password: passwordHash,
        type: UserType.MEMBER,
        isActive: true,
        isEmailVerified: true,
        emailVerifiedAt: new Date(),
        mustChangePassword: true,
        createdBy: 'seed',
      },
    });

    await tx.profile.create({
      data: {
        userId: account.id,
      },
    });

    await tx.userRole.create({
      data: {
        userId: account.id,
        roleId: superAdminRole.id,
        createdBy: 'seed',
      },
    });
  });

  return { skipped: false as const, email, generatedPassword: generated ? password : null };
}

/**
 * Provision the first SYSTEM_ADMIN (platform operator). Falls back to the
 * shared base defaults so a fresh checkout always gets one; override with
 * INITIAL_SYSTEM_ADMIN_EMAIL / _PASSWORD. type = SYSTEM.
 */
async function seedSystemAdmin(): Promise<{ status: 'exists' | 'created'; email?: string }> {
  const existing = await prisma.user.findFirst({
    where: { deletedAt: null, userRoles: { some: { role: { name: 'SYSTEM_ADMIN' } } } },
    select: { email: true },
  });
  if (existing) return { status: 'exists', email: existing.email };

  const email = process.env.INITIAL_SYSTEM_ADMIN_EMAIL?.trim() || DEFAULT_SYSTEM_ADMIN_EMAIL;
  const generated = !process.env.INITIAL_SYSTEM_ADMIN_PASSWORD;
  const password = process.env.INITIAL_SYSTEM_ADMIN_PASSWORD || generateInitialPassword();

  assertStrongPassword(password, 'INITIAL_SYSTEM_ADMIN_PASSWORD');
  const passwordHash = await bcrypt.hash(password, parseInt(process.env.BCRYPT_ROUNDS || '12', 10));
  const role = await prisma.role.findUniqueOrThrow({ where: { name: 'SYSTEM_ADMIN' } });

  await prisma.$transaction(async tx => {
    const user = await tx.user.create({
      data: {
        email,
        password: passwordHash,
        type: UserType.SYSTEM,
        isActive: true,
        isEmailVerified: true,
        emailVerifiedAt: new Date(),
        mustChangePassword: true,
        createdBy: 'seed',
      },
    });
    await tx.profile.create({ data: { userId: user.id } });
    await tx.userRole.create({ data: { userId: user.id, roleId: role.id, createdBy: 'seed' } });
  });

  return { status: 'created', email, generatedPassword: generated ? password : null };
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

async function main() {
  await seedPermissions();
  await seedRoles();
  await seedFeatureFlags();
  await seedSystemSettings();
  const result = await seedSuperAdmin();
  const system = await seedSystemAdmin();

  /* eslint-disable no-console */
  console.log('Seeding complete.');
  console.log(`  permissions:   ${SYSTEM_PERMISSIONS.length}`);
  console.log(`  roles:         ${SYSTEM_ROLES.length}`);
  console.log(`  feature flags: ${SYSTEM_FEATURE_FLAGS.length}`);
  console.log(`  settings:      ${SYSTEM_SETTINGS.length}`);
  if (result.skipped) {
    console.log(`  super admin:   already provisioned (${result.email}), no change.`);
  } else {
    console.log(`  super admin:   created (${result.email}). mustChangePassword=true.`);
    if (result.generatedPassword) {
      console.log(`                 one-time password (shown once): ${result.generatedPassword}`);
    }
  }
  if (system.status === 'exists') {
    console.log(`  system admin:  already provisioned (${system.email}), no change.`);
  } else {
    console.log(`  system admin:  created (${system.email}). mustChangePassword=true.`);
    if ('generatedPassword' in system && system.generatedPassword) {
      console.log(`                 one-time password (shown once): ${system.generatedPassword}`);
    }
  }
  /* eslint-enable no-console */
}

main()
  .catch(e => {
    // eslint-disable-next-line no-console
    console.error('Seeding failed:', e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
