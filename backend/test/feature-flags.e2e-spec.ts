import request from 'supertest';
import { createTestApp, TestContext } from './utils/app.factory';
import {
  bearer,
  createSuperAdmin,
  createSystemAdmin,
  createUser,
  loginAs,
  SeededAccount,
  STRONG_PASSWORD,
  stepUp,
} from './utils/auth';

describe('Feature Flags (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());

  let adminToken: string;
  // Step-up cookie for @StepUp-protected flag mutations (control-plane hardening).
  let stepUpCookie: string;
  let user: SeededAccount;
  let userToken: string;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await ctx.reset();
    await createSystemAdmin(ctx.prisma, 'root@example.com');
    const adminLogin = await loginAs(ctx.app, 'root@example.com');
    adminToken = adminLogin.accessToken;
    stepUpCookie = await stepUp(ctx.app, adminToken, STRONG_PASSWORD, adminLogin.mfaSecret);
    user = await createUser(ctx.prisma, 'tester@example.com');
    userToken = (await loginAs(ctx.app, 'tester@example.com')).accessToken;
  });

  const createFlag = (key: string, enabled = false) =>
    http()
      .post('/api/v1/features/definitions')
      .set(...bearer(adminToken))
      .set('Cookie', stepUpCookie)
      .send({ key, enabled })
      .expect(201);

  it('resolves a globally-OFF flag as false for a user with no override', async () => {
    await createFlag('beta', false);

    const res = await http()
      .get('/api/v1/features')
      .set(...bearer(userToken))
      .expect(200);

    expect(res.body.features.beta).toBe(false);
  });

  it('turns a globally-OFF flag ON for one user via an override', async () => {
    await createFlag('beta', false);

    await http()
      .put('/api/v1/features/definitions/beta/overrides')
      .set(...bearer(adminToken))
      .set('Cookie', stepUpCookie)
      .send({ userId: user.id, enabled: true })
      .expect(200);

    // the targeted user sees it...
    const forUser = await http()
      .get('/api/v1/features')
      .set(...bearer(userToken))
      .expect(200);
    expect(forUser.body.features.beta).toBe(true);

    // ...a different user still does not
    await createUser(ctx.prisma, 'other@example.com');
    const otherToken = (await loginAs(ctx.app, 'other@example.com')).accessToken;
    const forOther = await http()
      .get('/api/v1/features')
      .set(...bearer(otherToken))
      .expect(200);
    expect(forOther.body.features.beta).toBe(false);
  });

  it('keeps sub-features OFF when their module is OFF, and re-enables them via a module override', async () => {
    await createFlag('beta', false);
    await createFlag('beta.new-dashboard', true);

    // module OFF ⇒ sub OFF despite its own ON default
    let res = await http()
      .get('/api/v1/features')
      .set(...bearer(userToken))
      .expect(200);
    expect(res.body.features['beta.new-dashboard']).toBe(false);

    // override the module ON for this user ⇒ sub resolves ON for them
    await http()
      .put('/api/v1/features/definitions/beta/overrides')
      .set(...bearer(adminToken))
      .set('Cookie', stepUpCookie)
      .send({ userId: user.id, enabled: true })
      .expect(200);

    res = await http()
      .get('/api/v1/features')
      .set(...bearer(userToken))
      .expect(200);
    expect(res.body.features['beta.new-dashboard']).toBe(true);
  });

  it('removing an override falls the user back to the global default', async () => {
    await createFlag('beta', false);
    await http()
      .put('/api/v1/features/definitions/beta/overrides')
      .set(...bearer(adminToken))
      .set('Cookie', stepUpCookie)
      .send({ userId: user.id, enabled: true })
      .expect(200);

    await http()
      .delete(`/api/v1/features/definitions/beta/overrides/${user.id}`)
      .set(...bearer(adminToken))
      .set('Cookie', stepUpCookie)
      .expect(204);

    const res = await http()
      .get('/api/v1/features')
      .set(...bearer(userToken))
      .expect(200);
    expect(res.body.features.beta).toBe(false);
  });

  it('rejects a malformed flag key', async () => {
    await http()
      .post('/api/v1/features/definitions')
      .set(...bearer(adminToken))
      .set('Cookie', stepUpCookie)
      .send({ key: 'Not Valid!' })
      .expect(400);
  });

  it('enforces RBAC — a plain user cannot read or manage definitions', async () => {
    await http()
      .get('/api/v1/features/definitions')
      .set(...bearer(userToken))
      .expect(403);

    await http()
      .post('/api/v1/features/definitions')
      .set(...bearer(userToken))
      .send({ key: 'sneaky' })
      .expect(403);
  });

  it('enforces the control-plane boundary — a tenant SUPER_ADMIN cannot manage flags', async () => {
    await createSuperAdmin(ctx.prisma, 'tenantadmin@example.com');
    const superToken = (await loginAs(ctx.app, 'tenantadmin@example.com')).accessToken;
    // Feature flags are system-level: a tenant super-admin has no features:* perms.
    await http()
      .get('/api/v1/features/definitions')
      .set(...bearer(superToken))
      .expect(403);
  });

  it('lets any signed-in user read their own resolved features', async () => {
    await http()
      .get('/api/v1/features')
      .set(...bearer(userToken))
      .expect(200);
  });
});
