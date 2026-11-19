/**
 * RBAC catalogue for the e2e test database.
 *
 * Mirrors the system permissions/roles defined in `prisma/seed.ts`. It is
 * duplicated here (rather than imported) because `prisma/seed.ts` runs `main()`
 * on import — importing it would connect to the DB and provision a super admin
 * as a side effect. Keep this in sync with the seed.
 */

export const SYSTEM_PERMISSIONS: Array<{
  name: string;
  resource: string;
  action: string;
  description: string;
}> = [
  {
    name: 'users:read',
    resource: 'users',
    action: 'read',
    description: 'List/read any account',
  },
  {
    name: 'users:create',
    resource: 'users',
    action: 'create',
    description: 'Create accounts (users or admins)',
  },
  {
    name: 'users:update',
    resource: 'users',
    action: 'update',
    description: 'Update any account',
  },
  {
    name: 'users:disable',
    resource: 'users',
    action: 'disable',
    description: 'Disable or re-enable accounts',
  },
  {
    name: 'users:delete',
    resource: 'users',
    action: 'delete',
    description: 'Delete accounts',
  },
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
  { name: 'files:upload', resource: 'files', action: 'upload', description: 'Upload a file' },
  { name: 'files:read:own', resource: 'files', action: 'read', description: 'Read your own files' },
  {
    name: 'files:delete:own',
    resource: 'files',
    action: 'delete',
    description: 'Delete your own files',
  },
  { name: 'audit:read', resource: 'audit', action: 'read', description: 'Read the audit log' },
  { name: 'logs:read', resource: 'logs', action: 'read', description: 'Read application logs' },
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
  { name: 'tenants:read', resource: 'tenants', action: 'read', description: 'List/read tenants' },
  {
    name: 'tenants:manage',
    resource: 'tenants',
    action: 'manage',
    description: 'Create/update/deactivate tenants',
  },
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
];

const CONTROL_PLANE_PERMISSIONS = [
  'features:read',
  'features:manage',
  'tenants:read',
  'tenants:manage',
  'system:settings:read',
  'system:settings:manage',
];

export const SYSTEM_ROLES: Array<{
  name: string;
  description: string;
  rank: number;
  permissions: string[];
}> = [
  {
    name: 'SYSTEM_ADMIN',
    description: 'Platform operator — manages feature flags, tenants and system settings',
    rank: 100,
    permissions: [...CONTROL_PLANE_PERMISSIONS, 'users:read', 'audit:read', 'logs:read'],
  },
  {
    name: 'SUPER_ADMIN',
    description: 'Full tenant access including roles and permissions management',
    rank: 80,
    permissions: SYSTEM_PERMISSIONS.map((p) => p.name).filter(
      (n) => !CONTROL_PLANE_PERMISSIONS.includes(n),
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
