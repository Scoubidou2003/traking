import request from 'supertest';
import { createTestApp, TestContext } from './utils/app.factory';
import { createSuperAdmin, createUser, loginAs } from './utils/auth';

describe('Permissions (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());
  let token: string;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await ctx.reset();
    await createSuperAdmin(ctx.prisma, 'root@example.com');
    token = (await loginAs(ctx.app, 'root@example.com')).accessToken;
  });

  const auth = () => ['Authorization', `Bearer ${token}`] as [string, string];

  it('lists the seeded system permissions (paginated)', async () => {
    const res = await http()
      .get('/api/v1/permissions?limit=100')
      .set(...auth())
      .expect(200);
    expect(res.body.total).toBeGreaterThan(0);
    const names = (res.body.data as { name: string }[]).map((p) => p.name);
    expect(names).toEqual(expect.arrayContaining(['users:read', 'audit:read']));
  });

  it('creates and deletes a non-system permission', async () => {
    const created = await http()
      .post('/api/v1/permissions')
      .set(...auth())
      .send({ name: 'posts:read', resource: 'posts', action: 'read' })
      .expect(201);
    expect(created.body.id).toBeDefined();

    await http()
      .delete(`/api/v1/permissions/${created.body.id}`)
      .set(...auth())
      .expect(204);
  });

  it('rejects a malformed permission name', async () => {
    await http()
      .post('/api/v1/permissions')
      .set(...auth())
      .send({ name: 'NotValid', resource: 'x', action: 'y' })
      .expect(400);
  });

  it('refuses to delete a system permission', async () => {
    const sys = await ctx.prisma.permission.findUniqueOrThrow({ where: { name: 'users:read' } });
    await http()
      .delete(`/api/v1/permissions/${sys.id}`)
      .set(...auth())
      .expect((res) => {
        expect([400, 403]).toContain(res.status);
      });
  });

  it('enforces RBAC — a plain user cannot read permissions', async () => {
    await createUser(ctx.prisma, 'plainperm@example.com');
    const userToken = (await loginAs(ctx.app, 'plainperm@example.com')).accessToken;
    await http().get('/api/v1/permissions').set('Authorization', `Bearer ${userToken}`).expect(403);
  });
});
