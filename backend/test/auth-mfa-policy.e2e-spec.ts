import request from 'supertest';
import { createTestApp, TestContext } from './utils/app.factory';
import {
  bearer,
  createSystemAdmin,
  createUser,
  lastMailedCode,
  loginAs,
  STRONG_PASSWORD,
} from './utils/auth';

/**
 * MFA_REQUIRED_FOR_PRIVILEGED=true: privileged roles are forced into 2FA and,
 * having never enrolled anything, are challenged with an emailed code.
 */
describe('Auth — MFA forced on privileged roles (e2e)', () => {
  let ctx: TestContext;
  const previous = process.env.MFA_REQUIRED_FOR_PRIVILEGED;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    // configuration() reads process.env when the module compiles.
    process.env.MFA_REQUIRED_FOR_PRIVILEGED = 'true';
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.close();
    if (previous === undefined) delete process.env.MFA_REQUIRED_FOR_PRIVILEGED;
    else process.env.MFA_REQUIRED_FOR_PRIVILEGED = previous;
  });

  beforeEach(async () => {
    await ctx.reset();
  });

  it('challenges a privileged account with an emailed code, no enrolment needed', async () => {
    await createSystemAdmin(ctx.prisma, 'root@example.com');
    const login = await http()
      .post('/api/v1/auth/login')
      .send({ email: 'root@example.com', password: STRONG_PASSWORD })
      .expect(200);
    expect(login.body).toEqual(expect.objectContaining({ mfaRequired: true, mfaMethod: 'EMAIL' }));

    await http()
      .post('/api/v1/auth/login/mfa')
      .send({ mfaToken: login.body.mfaToken, code: lastMailedCode(ctx.email, 'root@example.com') })
      .expect(200);
  });

  it('refuses to let a forced account disable 2FA', async () => {
    await createSystemAdmin(ctx.prisma, 'root@example.com');
    const { accessToken } = await loginAs(ctx.app, 'root@example.com', STRONG_PASSWORD, {
      inbox: ctx.email,
    });

    const status = await http()
      .get('/api/v1/auth/mfa')
      .set(...bearer(accessToken))
      .expect(200);
    expect(status.body).toEqual({ enabled: false, method: 'EMAIL', required: true });

    await http()
      .post('/api/v1/auth/step-up/send-code')
      .set(...bearer(accessToken))
      .expect(200);
    const stepUp = await http()
      .post('/api/v1/auth/step-up')
      .set(...bearer(accessToken))
      .send({ password: STRONG_PASSWORD, code: lastMailedCode(ctx.email, 'root@example.com') })
      .expect(200);
    const setCookie = stepUp.headers['set-cookie'] as unknown as string[];
    const cookie = setCookie.find((c) => c.startsWith('stepup='))!.split(';')[0];

    await http()
      .post('/api/v1/auth/mfa/disable')
      .set(...bearer(accessToken))
      .set('Cookie', cookie)
      .expect(400);
  });

  it('still lets ordinary users sign in without 2FA', async () => {
    await createUser(ctx.prisma, 'plain@example.com');
    const res = await http()
      .post('/api/v1/auth/login')
      .send({ email: 'plain@example.com', password: STRONG_PASSWORD })
      .expect(200);
    expect(res.body.accessToken).toEqual(expect.any(String));
  });
});
