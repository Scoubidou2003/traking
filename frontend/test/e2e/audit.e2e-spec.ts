import request from 'supertest';
import { AuditStatus } from '@prisma/client';
import { AuditAction } from '@/server/modules/audit/audit-actions';
import { createTestApp, TestContext } from './utils/app.factory';
import {
  STRONG_PASSWORD,
  createAccount,
  createSuperAdmin,
  createSystemAdmin,
  createUser,
  loginAs,
} from './utils/auth';

describe('Audit (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await ctx.reset();
  });

  it('records an audit entry for an audited action and lists it', async () => {
    // Registration writes an ACCOUNT_CREATED audit row synchronously.
    await http()
      .post('/api/v1/auth/register')
      .send({ email: 'audited@example.com', password: STRONG_PASSWORD })
      .expect(201);

    await createSuperAdmin(ctx.prisma, 'root@example.com');
    const { accessToken } = await loginAs(ctx.app, 'root@example.com');

    const res = await http()
      .get('/api/v1/admin/audit')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const data = res.body.data ?? res.body;
    expect(Array.isArray(data)).toBe(true);
    expect(data.length).toBeGreaterThan(0);
  });

  it('filters audit entries by action', async () => {
    await http()
      .post('/api/v1/auth/register')
      .send({ email: 'filtered@example.com', password: STRONG_PASSWORD })
      .expect(201);

    await createSuperAdmin(ctx.prisma, 'root@example.com');
    const { accessToken } = await loginAs(ctx.app, 'root@example.com');

    const res = await http()
      .get('/api/v1/admin/audit?action=ACCOUNT_CREATED')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const data = res.body.data ?? res.body;
    for (const row of data) {
      expect(row.action).toBe('ACCOUNT_CREATED');
    }
  });

  it('accepts an unknown action filter and matches nothing', async () => {
    // `action` is free-form: the interceptor derives names from routes, so a
    // module added later records actions this build has never seen. Rejecting
    // an unrecognised name would make those rows unfilterable.
    await createSuperAdmin(ctx.prisma, 'root@example.com');
    const { accessToken } = await loginAs(ctx.app, 'root@example.com');
    const res = await http()
      .get('/api/v1/admin/audit?action=SOME_FUTURE_MODULE_ACTION')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(res.body.data).toEqual([]);
    expect(res.body.total).toBe(0);
  });

  it('enforces RBAC — a plain user cannot read the audit log', async () => {
    await createUser(ctx.prisma, 'plainaudit@example.com');
    const { accessToken } = await loginAs(ctx.app, 'plainaudit@example.com');
    await http()
      .get('/api/v1/admin/audit')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(403);
  });

  it('stores resolved actor and resource names alongside the ids', async () => {
    await createAccount(ctx.prisma, {
      email: 'ada@example.com',
      roleName: 'SUPER_ADMIN',
      firstName: 'Ada',
      lastName: 'Lovelace',
    });
    const { accessToken } = await loginAs(ctx.app, 'ada@example.com');

    // A non-system role we can update through the API (ROLE_UPDATED carries :id).
    const role = await ctx.prisma.role.create({
      data: { name: 'AUDIT_TARGET_ROLE', description: 'before', rank: 5, isSystem: false },
    });

    await http()
      .patch(`/api/v1/roles/${role.id}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ description: 'after' })
      .expect(200);

    const res = await http()
      .get('/api/v1/admin/audit?action=ROLE_UPDATED')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const data = res.body.data ?? res.body;
    const row = data.find((r: { resourceId?: string }) => r.resourceId === role.id);
    expect(row).toBeDefined();
    // Ids preserved…
    expect(row.resourceId).toBe(role.id);
    // …and the human-readable snapshots resolved.
    expect(row.resourceName).toBe('AUDIT_TARGET_ROLE');
    expect(row.actorName).toBe('Ada Lovelace');
    expect(row.actorEmail).toBe('ada@example.com');
  });

  describe('tenant scoping', () => {
    // Seed two tenants and one audit row per tenant (+ one platform row).
    async function seedTenantRows() {
      const a = await ctx.prisma.tenant.create({ data: { name: 'Tenant A', slug: 'tenant-a' } });
      const b = await ctx.prisma.tenant.create({ data: { name: 'Tenant B', slug: 'tenant-b' } });
      await ctx.prisma.auditLog.createMany({
        data: [
          { action: AuditAction.ACCOUNT_UPDATED, status: AuditStatus.SUCCESS, tenantId: a.id },
          { action: AuditAction.ACCOUNT_UPDATED, status: AuditStatus.SUCCESS, tenantId: b.id },
          { action: AuditAction.ACCOUNT_UPDATED, status: AuditStatus.SUCCESS, tenantId: null },
        ],
      });
      return { a, b };
    }

    it('scopes a tenant admin to their own tenant, ignoring a tenantId override', async () => {
      const { a, b } = await seedTenantRows();
      await createAccount(ctx.prisma, {
        email: 'tenant-admin@example.com',
        roleName: 'SUPER_ADMIN',
        tenantId: a.id,
      });
      const { accessToken } = await loginAs(ctx.app, 'tenant-admin@example.com');

      // Even asking for tenant B, the member only ever sees tenant A rows.
      const res = await http()
        .get(`/api/v1/admin/audit?tenantId=${b.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const data = res.body.data ?? res.body;
      expect(data.length).toBeGreaterThan(0);
      for (const row of data) {
        expect(row.tenantId).toBe(a.id);
      }
    });

    it('lets a SYSTEM operator filter by any tenant', async () => {
      const { b } = await seedTenantRows();
      await createSystemAdmin(ctx.prisma, 'sysaudit@example.com');
      const { accessToken } = await loginAs(ctx.app, 'sysaudit@example.com');

      const res = await http()
        .get(`/api/v1/admin/audit?tenantId=${b.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const data = res.body.data ?? res.body;
      expect(data.length).toBeGreaterThan(0);
      for (const row of data) {
        expect(row.tenantId).toBe(b.id);
      }
    });
  });
});
