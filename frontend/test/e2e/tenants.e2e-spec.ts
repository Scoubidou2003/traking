import request from 'supertest';
import { createTestApp, TestContext } from './utils/app.factory';
import {
  bearer,
  createSuperAdmin,
  createSystemAdmin,
  loginAs,
  STRONG_PASSWORD,
  stepUp,
} from './utils/auth';

describe('Tenants (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());
  let sysToken: string;
  // Step-up cookie required by @StepUp-protected tenant mutations.
  let stepUpCookie: string;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await ctx.reset();
    await createSystemAdmin(ctx.prisma, 'ops@example.com');
    const login = await loginAs(ctx.app, 'ops@example.com');
    sysToken = login.accessToken;
    stepUpCookie = await stepUp(ctx.app, sysToken, STRONG_PASSWORD, login.mfaSecret);
  });

  it('lets a SYSTEM_ADMIN create, read, update and delete a tenant', async () => {
    const created = await http()
      .post('/api/v1/tenants')
      .set(...bearer(sysToken))
      .set('Cookie', stepUpCookie)
      .send({ name: 'Acme Corp', slug: 'acme' })
      .expect(201);
    const id = created.body.id;
    expect(created.body.slug).toBe('acme');

    await http()
      .get(`/api/v1/tenants/${id}`)
      .set(...bearer(sysToken))
      .expect(200);

    await http()
      .patch(`/api/v1/tenants/${id}`)
      .set(...bearer(sysToken))
      .set('Cookie', stepUpCookie)
      .send({ isActive: false })
      .expect(200)
      .expect((res) => expect(res.body.isActive).toBe(false));

    await http()
      .delete(`/api/v1/tenants/${id}`)
      .set(...bearer(sysToken))
      .set('Cookie', stepUpCookie)
      .expect(204);

    await http()
      .get(`/api/v1/tenants/${id}`)
      .set(...bearer(sysToken))
      .expect(404);
  });

  it('rejects a duplicate slug', async () => {
    await http()
      .post('/api/v1/tenants')
      .set(...bearer(sysToken))
      .set('Cookie', stepUpCookie)
      .send({ name: 'One', slug: 'dup' })
      .expect(201);
    await http()
      .post('/api/v1/tenants')
      .set(...bearer(sysToken))
      .set('Cookie', stepUpCookie)
      .send({ name: 'Two', slug: 'dup' })
      .expect(409);
  });

  it('rejects a malformed slug', async () => {
    await http()
      .post('/api/v1/tenants')
      .set(...bearer(sysToken))
      .set('Cookie', stepUpCookie)
      .send({ name: 'Bad', slug: 'Not Valid' })
      .expect(400);
  });

  it('requires step-up re-auth for a tenant mutation (403 without the stepup cookie)', async () => {
    await http()
      .post('/api/v1/tenants')
      .set(...bearer(sysToken))
      .send({ name: 'NoStepUp', slug: 'nostepup' })
      .expect(403)
      .expect((res) => expect(res.body.errorCode).toBe('STEP_UP_REQUIRED'));
  });

  it('enforces the control-plane boundary — a tenant SUPER_ADMIN cannot manage tenants', async () => {
    await createSuperAdmin(ctx.prisma, 'tenantadmin@example.com');
    const superToken = (await loginAs(ctx.app, 'tenantadmin@example.com')).accessToken;
    await http()
      .get('/api/v1/tenants')
      .set(...bearer(superToken))
      .expect(403);
    await http()
      .post('/api/v1/tenants')
      .set(...bearer(superToken))
      .send({ name: 'X', slug: 'x' })
      .expect(403);
  });
});
