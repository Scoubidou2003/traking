import request from 'supertest';
import { generateSync } from 'otplib';
import { createTestApp, TestContext } from './utils/app.factory';
import {
  bearer,
  createSystemAdmin,
  createUser,
  lastMailedCode,
  loginAs,
  STRONG_PASSWORD,
  stepUp,
} from './utils/auth';

describe('Auth — MFA & step-up (e2e)', () => {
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

  /** Password login that is expected to be challenged; returns the challenge body. */
  async function challengedLogin(email: string) {
    const res = await http()
      .post('/api/v1/auth/login')
      .send({ email, password: STRONG_PASSWORD })
      .expect(200);
    expect(res.body.accessToken).toBeUndefined();
    expect(res.body.mfaRequired).toBe(true);
    return res.body as { mfaToken: string; mfaMethod: 'EMAIL' | 'TOTP' };
  }

  describe('off by default', () => {
    it('issues tokens directly to a privileged account that never opted in', async () => {
      await createSystemAdmin(ctx.prisma, 'root@example.com');
      const res = await http()
        .post('/api/v1/auth/login')
        .send({ email: 'root@example.com', password: STRONG_PASSWORD })
        .expect(200);
      expect(res.body.accessToken).toEqual(expect.any(String));
      expect(res.body.mfaRequired).toBeUndefined();
    });

    it('reports 2FA as off, on email, and not required', async () => {
      await createUser(ctx.prisma, 'plain@example.com');
      const { accessToken } = await loginAs(ctx.app, 'plain@example.com');
      const res = await http()
        .get('/api/v1/auth/mfa')
        .set(...bearer(accessToken))
        .expect(200);
      expect(res.body).toEqual({ enabled: false, method: 'EMAIL', required: false });
    });
  });

  describe('email 2FA (default method)', () => {
    it('challenges the next login with a mailed code', async () => {
      await createUser(ctx.prisma, 'optin@example.com');
      const { accessToken } = await loginAs(ctx.app, 'optin@example.com');
      // A stolen access token alone cannot change the second factor.
      await http()
        .post('/api/v1/auth/mfa/email/enable')
        .set(...bearer(accessToken))
        .expect(403);
      await http()
        .post('/api/v1/auth/mfa/email/enable')
        .set(...bearer(accessToken))
        .set('Cookie', await stepUp(ctx.app, accessToken))
        .expect(200);

      const { mfaToken, mfaMethod } = await challengedLogin('optin@example.com');
      expect(mfaMethod).toBe('EMAIL');

      await http().post('/api/v1/auth/login/mfa').send({ mfaToken, code: '000000' }).expect(401);

      const done = await http()
        .post('/api/v1/auth/login/mfa')
        .send({ mfaToken, code: lastMailedCode(ctx.email, 'optin@example.com') })
        .expect(200);
      expect(done.body.accessToken).toEqual(expect.any(String));
      const setCookie = done.headers['set-cookie'] as unknown as string[];
      expect(setCookie.some((c) => c.startsWith('refreshToken='))).toBe(true);
    });

    it('invalidates the previous code on resend', async () => {
      await createUser(ctx.prisma, 'resend@example.com');
      const { accessToken } = await loginAs(ctx.app, 'resend@example.com');
      await http()
        .post('/api/v1/auth/mfa/email/enable')
        .set(...bearer(accessToken))
        .set('Cookie', await stepUp(ctx.app, accessToken))
        .expect(200);

      const { mfaToken } = await challengedLogin('resend@example.com');
      const first = lastMailedCode(ctx.email, 'resend@example.com');
      await http().post('/api/v1/auth/login/mfa/resend').send({ mfaToken }).expect(200);
      const second = lastMailedCode(ctx.email, 'resend@example.com');

      // Two random 6-digit codes can collide (1 in a million); only then skip.
      if (first !== second) {
        await http().post('/api/v1/auth/login/mfa').send({ mfaToken, code: first }).expect(401);
      }
      await http().post('/api/v1/auth/login/mfa').send({ mfaToken, code: second }).expect(200);
    });

    it('rejects using the challenge token as a bearer access token', async () => {
      await createUser(ctx.prisma, 'bearer@example.com');
      const { accessToken } = await loginAs(ctx.app, 'bearer@example.com');
      await http()
        .post('/api/v1/auth/mfa/email/enable')
        .set(...bearer(accessToken))
        .set('Cookie', await stepUp(ctx.app, accessToken))
        .expect(200);

      const { mfaToken } = await challengedLogin('bearer@example.com');
      await http()
        .get('/api/v1/auth/me')
        .set(...bearer(mfaToken))
        .expect(401);
    });
  });

  describe('authenticator app (opt-in upgrade)', () => {
    it('switches from email to TOTP, then back to email with step-up', async () => {
      await createUser(ctx.prisma, 'totp@example.com');
      const { accessToken } = await loginAs(ctx.app, 'totp@example.com');
      // Changing the second factor requires a fresh re-authentication.
      const su = await stepUp(ctx.app, accessToken);
      await http()
        .post('/api/v1/auth/mfa/email/enable')
        .set(...bearer(accessToken))
        .set('Cookie', su)
        .expect(200);

      // Enrol the app; email stays active until the first code confirms it.
      await http()
        .post('/api/v1/auth/mfa/enroll')
        .set(...bearer(accessToken))
        .expect(403);
      const enroll = await http()
        .post('/api/v1/auth/mfa/enroll')
        .set(...bearer(accessToken))
        .set('Cookie', su)
        .expect(200);
      expect(enroll.body.otpauthUrl).toContain('otpauth://totp/');
      const secret = enroll.body.secret as string;
      await http()
        .post('/api/v1/auth/mfa/verify-enroll')
        .set(...bearer(accessToken))
        .set('Cookie', su)
        .send({ code: generateSync({ secret }) })
        .expect(200);

      const status = await http()
        .get('/api/v1/auth/mfa')
        .set(...bearer(accessToken))
        .expect(200);
      expect(status.body).toEqual({ enabled: true, method: 'TOTP', required: false });

      const challenge = await challengedLogin('totp@example.com');
      expect(challenge.mfaMethod).toBe('TOTP');
      const next = await loginAs(ctx.app, 'totp@example.com', STRONG_PASSWORD, { secret });

      // Going back to email weakens the account, so it needs step-up.
      await http()
        .post('/api/v1/auth/mfa/switch-to-email')
        .set(...bearer(next.accessToken))
        .expect(403);
      const cookie = await stepUp(ctx.app, next.accessToken, STRONG_PASSWORD, secret, true);
      await http()
        .post('/api/v1/auth/mfa/switch-to-email')
        .set(...bearer(next.accessToken))
        .set('Cookie', cookie)
        .expect(200);

      expect((await challengedLogin('totp@example.com')).mfaMethod).toBe('EMAIL');
    });
  });

  describe('step-up re-auth', () => {
    it('requires step-up with a mailed code to disable email 2FA', async () => {
      await createUser(ctx.prisma, 'off@example.com');
      const first = await loginAs(ctx.app, 'off@example.com');
      await http()
        .post('/api/v1/auth/mfa/email/enable')
        .set(...bearer(first.accessToken))
        .set('Cookie', await stepUp(ctx.app, first.accessToken))
        .expect(200);
      const { accessToken } = await loginAs(ctx.app, 'off@example.com', STRONG_PASSWORD, {
        inbox: ctx.email,
      });

      await http()
        .post('/api/v1/auth/mfa/disable')
        .set(...bearer(accessToken))
        .expect(403)
        .expect((res) => expect(res.body.errorCode).toBe('STEP_UP_REQUIRED'));

      // Password alone is not enough while 2FA is on.
      await http()
        .post('/api/v1/auth/step-up')
        .set(...bearer(accessToken))
        .send({ password: STRONG_PASSWORD })
        .expect(401);

      await http()
        .post('/api/v1/auth/step-up/send-code')
        .set(...bearer(accessToken))
        .expect(200);
      const res = await http()
        .post('/api/v1/auth/step-up')
        .set(...bearer(accessToken))
        .send({ password: STRONG_PASSWORD, code: lastMailedCode(ctx.email, 'off@example.com') })
        .expect(200);
      const setCookie = res.headers['set-cookie'] as unknown as string[];
      const cookie = setCookie.find((c) => c.startsWith('stepup='))!.split(';')[0];

      await http()
        .post('/api/v1/auth/mfa/disable')
        .set(...bearer(accessToken))
        .set('Cookie', cookie)
        .expect(200);

      const after = await http()
        .post('/api/v1/auth/login')
        .send({ email: 'off@example.com', password: STRONG_PASSWORD })
        .expect(200);
      expect(after.body.accessToken).toEqual(expect.any(String));
    });

    it('fails step-up with a wrong password', async () => {
      await createUser(ctx.prisma, 'sp@example.com');
      const { accessToken } = await loginAs(ctx.app, 'sp@example.com');
      await http()
        .post('/api/v1/auth/step-up')
        .set(...bearer(accessToken))
        .send({ password: 'WrongPass9!' })
        .expect(401);
    });
  });
});
