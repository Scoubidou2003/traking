/**
 * HexaTrace RBAC catalogue — permissions and organization roles of the
 * logistics domain. Imported by prisma/seed.ts (to provision them) and by the
 * e2e helpers (to mirror them), so there is a single source of truth.
 *
 * The platform super-administrator is the existing SYSTEM_ADMIN role
 * (type=SYSTEM, no tenant). Every role below is an organization role: its
 * holders belong to exactly one tenant and every query is confined to it.
 */

export const LogisticsPermission = {
  ORG_READ: 'org:read',
  ORG_MANAGE: 'org:manage',
  MEMBERS_READ: 'members:read',
  MEMBERS_MANAGE: 'members:manage',
  AGENCIES_READ: 'agencies:read',
  AGENCIES_MANAGE: 'agencies:manage',
  CUSTOMERS_READ: 'customers:read',
  CUSTOMERS_MANAGE: 'customers:manage',
  SHIPMENTS_READ: 'shipments:read',
  SHIPMENTS_CREATE: 'shipments:create',
  SHIPMENTS_UPDATE: 'shipments:update',
  SHIPMENTS_CANCEL: 'shipments:cancel',
  SHIPMENTS_ASSIGN: 'shipments:assign',
  SHIPMENTS_TRANSITION: 'shipments:transition',
  SHIPMENTS_CORRECT: 'shipments:correct',
  SHIPMENTS_EXPORT: 'shipments:export',
  SCANS_CREATE: 'scans:create',
  COURIERS_READ: 'couriers:read',
  COURIERS_MANAGE: 'couriers:manage',
  TOURS_READ: 'tours:read',
  TOURS_MANAGE: 'tours:manage',
  /** Courier self-service: own missions, own tours, own position, proofs. */
  COURIER_SELF: 'courier:self',
  LOCATIONS_READ: 'locations:read',
  LOCATIONS_HISTORY: 'locations:history',
  PROOFS_READ: 'proofs:read',
  DASHBOARD_READ: 'dashboard:read',
  /** Self-registered customer: own bookings and parcels across carriers. */
  CUSTOMER_SELF: 'customer:self',
  /** Read and handle recipient requests and messages addressed to the company. */
  REQUESTS_MANAGE: 'requests:manage',
} as const;

export type LogisticsPermissionName =
  (typeof LogisticsPermission)[keyof typeof LogisticsPermission];

const P = LogisticsPermission;

export const LOGISTICS_PERMISSIONS: Array<{
  name: string;
  resource: string;
  action: string;
  description: string;
}> = [
  {
    name: P.ORG_READ,
    resource: 'org',
    action: 'read',
    description: 'Read own organization profile',
  },
  {
    name: P.ORG_MANAGE,
    resource: 'org',
    action: 'manage',
    description: 'Edit organization settings',
  },
  {
    name: P.MEMBERS_READ,
    resource: 'members',
    action: 'read',
    description: 'List organization members',
  },
  {
    name: P.MEMBERS_MANAGE,
    resource: 'members',
    action: 'manage',
    description: 'Add, disable and re-role members',
  },
  { name: P.AGENCIES_READ, resource: 'agencies', action: 'read', description: 'List agencies' },
  {
    name: P.AGENCIES_MANAGE,
    resource: 'agencies',
    action: 'manage',
    description: 'Create and edit agencies',
  },
  {
    name: P.CUSTOMERS_READ,
    resource: 'customers',
    action: 'read',
    description: 'Read shippers and recipients',
  },
  {
    name: P.CUSTOMERS_MANAGE,
    resource: 'customers',
    action: 'manage',
    description: 'Create and edit shippers and recipients',
  },
  {
    name: P.SHIPMENTS_READ,
    resource: 'shipments',
    action: 'read',
    description: 'List and read shipments',
  },
  {
    name: P.SHIPMENTS_CREATE,
    resource: 'shipments',
    action: 'create',
    description: 'Create shipments',
  },
  {
    name: P.SHIPMENTS_UPDATE,
    resource: 'shipments',
    action: 'update',
    description: 'Edit shipment details',
  },
  {
    name: P.SHIPMENTS_CANCEL,
    resource: 'shipments',
    action: 'cancel',
    description: 'Cancel shipments',
  },
  {
    name: P.SHIPMENTS_ASSIGN,
    resource: 'shipments',
    action: 'assign',
    description: 'Assign shipments to couriers and tours',
  },
  {
    name: P.SHIPMENTS_TRANSITION,
    resource: 'shipments',
    action: 'transition',
    description: 'Record operational status changes',
  },
  {
    name: P.SHIPMENTS_CORRECT,
    resource: 'shipments',
    action: 'correct',
    description: 'Record audited corrections of the history',
  },
  {
    name: P.SHIPMENTS_EXPORT,
    resource: 'shipments',
    action: 'export',
    description: 'Export shipments as CSV',
  },
  { name: P.SCANS_CREATE, resource: 'scans', action: 'create', description: 'Scan parcels' },
  { name: P.COURIERS_READ, resource: 'couriers', action: 'read', description: 'List couriers' },
  {
    name: P.COURIERS_MANAGE,
    resource: 'couriers',
    action: 'manage',
    description: 'Create and edit couriers',
  },
  { name: P.TOURS_READ, resource: 'tours', action: 'read', description: 'List tours' },
  {
    name: P.TOURS_MANAGE,
    resource: 'tours',
    action: 'manage',
    description: 'Plan tours and manage their stops',
  },
  {
    name: P.COURIER_SELF,
    resource: 'courier',
    action: 'self',
    description: 'Courier app: own missions, tours, position and proofs',
  },
  {
    name: P.LOCATIONS_READ,
    resource: 'locations',
    action: 'read',
    description: 'See the live position of couriers on tour',
  },
  {
    name: P.LOCATIONS_HISTORY,
    resource: 'locations',
    action: 'history',
    description: 'Read the GPS trace of a tour (audited)',
  },
  {
    name: P.PROOFS_READ,
    resource: 'proofs',
    action: 'read',
    description: 'View proofs of delivery (audited)',
  },
  {
    name: P.DASHBOARD_READ,
    resource: 'dashboard',
    action: 'read',
    description: 'Read operational statistics',
  },
  {
    name: P.CUSTOMER_SELF,
    resource: 'customer',
    action: 'self',
    description: 'Customer space: own online bookings and parcels',
  },
  {
    name: P.REQUESTS_MANAGE,
    resource: 'requests',
    action: 'manage',
    description: 'Handle recipient requests, claims and messages',
  },
];

const SELF_SERVICE = ['profile:read:own', 'profile:update:own'];

const READ_ONLY = [
  P.ORG_READ,
  P.AGENCIES_READ,
  P.CUSTOMERS_READ,
  P.SHIPMENTS_READ,
  P.COURIERS_READ,
  P.TOURS_READ,
  P.DASHBOARD_READ,
];

const DISPATCH = [
  ...READ_ONLY,
  P.CUSTOMERS_MANAGE,
  P.SHIPMENTS_CREATE,
  P.SHIPMENTS_UPDATE,
  P.SHIPMENTS_CANCEL,
  P.SHIPMENTS_ASSIGN,
  P.SHIPMENTS_TRANSITION,
  P.SHIPMENTS_EXPORT,
  P.SCANS_CREATE,
  P.TOURS_MANAGE,
  P.LOCATIONS_READ,
  P.PROOFS_READ,
  P.REQUESTS_MANAGE,
];

const ORG_ADMIN = [
  ...DISPATCH,
  P.ORG_MANAGE,
  P.MEMBERS_READ,
  P.MEMBERS_MANAGE,
  P.AGENCIES_MANAGE,
  P.COURIERS_MANAGE,
  P.SHIPMENTS_CORRECT,
  P.LOCATIONS_HISTORY,
  'audit:read',
];

export const LogisticsRole = {
  ORGANIZATION_OWNER: 'ORGANIZATION_OWNER',
  ORGANIZATION_ADMIN: 'ORGANIZATION_ADMIN',
  DISPATCHER: 'DISPATCHER',
  CUSTOMER_SUPPORT: 'CUSTOMER_SUPPORT',
  COURIER: 'COURIER',
  READ_ONLY: 'READ_ONLY',
  CUSTOMER: 'CUSTOMER',
} as const;

export type LogisticsRoleName = (typeof LogisticsRole)[keyof typeof LogisticsRole];

/** Ranks sit below SYSTEM_ADMIN (100) so the platform operator outranks every org role. */
export const LOGISTICS_ROLES: Array<{
  name: LogisticsRoleName;
  description: string;
  rank: number;
  permissions: string[];
}> = [
  {
    name: LogisticsRole.ORGANIZATION_OWNER,
    description: 'Owner of a delivery company — full access to its workspace',
    rank: 80,
    permissions: [...ORG_ADMIN, ...SELF_SERVICE],
  },
  {
    name: LogisticsRole.ORGANIZATION_ADMIN,
    description: 'Administers the company: members, agencies, couriers, operations',
    rank: 70,
    permissions: [...ORG_ADMIN, ...SELF_SERVICE],
  },
  {
    name: LogisticsRole.DISPATCHER,
    description: 'Runs daily operations: shipments, assignments, tours, incidents',
    rank: 50,
    permissions: [...DISPATCH, ...SELF_SERVICE],
  },
  {
    name: LogisticsRole.CUSTOMER_SUPPORT,
    description: 'Answers customers: reads shipments, their history and proofs',
    rank: 40,
    permissions: [...READ_ONLY, P.PROOFS_READ, P.REQUESTS_MANAGE, ...SELF_SERVICE],
  },
  {
    name: LogisticsRole.COURIER,
    description: 'Delivers parcels with the mobile courier app',
    rank: 20,
    permissions: [P.COURIER_SELF, P.SCANS_CREATE, ...SELF_SERVICE],
  },
  {
    name: LogisticsRole.READ_ONLY,
    description: 'Read-only access to the company workspace',
    rank: 15,
    permissions: [...READ_ONLY, ...SELF_SERVICE],
  },
];

/**
 * Self-registered individual (public sign-up). Not an organization role: the
 * account has no tenant; its bookings live in the carriers' tenants through a
 * Customer row linked to the user.
 */
export const CUSTOMER_ROLE = {
  name: LogisticsRole.CUSTOMER,
  description: 'Individual customer: sends and follows parcels from the public site',
  rank: 5,
  permissions: [P.CUSTOMER_SELF, ...SELF_SERVICE],
};

/** Roles an organization may hand out to its own members (never SYSTEM_ADMIN). */
export const ORGANIZATION_ROLE_NAMES: readonly string[] = LOGISTICS_ROLES.map((r) => r.name);

/** Everything the seed must provision. */
export const ALL_LOGISTICS_ROLES = [...LOGISTICS_ROLES, CUSTOMER_ROLE];
