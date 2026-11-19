import { UserType, LoginMethod, PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { generateSync } from 'otplib';
import type { INestApplication } from './app.factory';
import { FakeEmailService } from './fakes';

/** A password that satisfies the IsStrongPassword policy (>=10, upper/lower/digit/symbol). */
export const STRONG_PASSWORD = 'CorrectHorse9!';

export interface SeededAccount {
  id: string;
  email: string;
  password: string;
}

interface CreateAccountOpts {
  email: string;
  password?: string;
  type?: UserType;
  roleName?: 'SYSTEM_ADMIN' | 'SUPER_ADMIN' | 'ADMIN' | 'USER';
  isEmailVerified?: boolean;
  mustChangePassword?: boolean;
  loginMethod?: LoginMethod;
  firstName?: string;
  lastName?: string;
  tenantId?: string;
}

/**
 * Create a ready-to-login account directly via Prisma (bypassing the invite
 * flow), optionally attaching one seeded role. Returns the plaintext password
 * so the caller can log in.
 */
export async function createAccount(
  prisma: PrismaClient,
  opts: CreateAccountOpts,
): Promise<SeededAccount> {
  const password = opts.password ?? STRONG_PASSWORD;
  const passwordHash = await bcrypt.hash(password, 10);

  const account = await prisma.user.create({
    data: {
      email: opts.email,
      password: passwordHash,
      type: opts.type ?? UserType.MEMBER,
      isEmailVerified: opts.isEmailVerified ?? true,
      emailVerifiedAt: opts.isEmailVerified === false ? null : new Date(),
      mustChangePassword: opts.mustChangePassword ?? false,
      loginMethod: opts.loginMethod ?? LoginMethod.PASSWORD,
      ...(opts.tenantId && { tenantId: opts.tenantId }),
      profile: { create: { firstName: opts.firstName, lastName: opts.lastName } },
    },
  });

  if (opts.roleName) {
    const role = await prisma.role.findUniqueOrThrow({ where: { name: opts.roleName } });
    await prisma.userRole.create({ data: { userId: account.id, roleId: role.id } });
  }

  return { id: account.id, email: account.email, password };
}

/** Convenience: a verified end-user (MEMBER) with the USER role. */
export function createUser(prisma: PrismaClient, email: string): Promise<SeededAccount> {
  return createAccount(prisma, { email, roleName: 'USER' });
}

/** Convenience: a tenant SUPER_ADMIN (MEMBER type, SUPER_ADMIN role → rank 80). */
export function createSuperAdmin(prisma: PrismaClient, email: string): Promise<SeededAccount> {
  return createAccount(prisma, { email, roleName: 'SUPER_ADMIN' });
}

/** Convenience: a platform SYSTEM_ADMIN (SYSTEM type, SYSTEM_ADMIN role → rank 100). */
export function createSystemAdmin(prisma: PrismaClient, email: string): Promise<SeededAccount> {
  return createAccount(prisma, { email, type: UserType.SYSTEM, roleName: 'SYSTEM_ADMIN' });
}

export interface LoginResult {
  accessToken: string;
  refreshCookie: string | undefined;
  /** The TOTP secret used, when the login went through a TOTP challenge. */
  mfaSecret?: string;
  body: Record<string, unknown>;
}

function refreshCookieOf(res: request.Response): string | undefined {
  const setCookie = res.headers['set-cookie'] as unknown as string[] | undefined;
  return setCookie?.find((c) => c.startsWith('refreshToken='));
}

/** Most recent code mailed to `to` by the recording email fake. */
export function lastMailedCode(inbox: FakeEmailService, to: string): string {
  const mail = [...inbox.sent].reverse().find((m) => m.type === 'login-otp' && m.to === to);
  if (!mail) throw new Error(`no code was mailed to ${to}`);
  return mail.payload.code as string;
}

/**
 * Log in via the HTTP API and return the access token + refresh cookie.
 *
 * 2FA is opt-in, so most accounts get a session straight away. When the login
 * is challenged, this helper completes it: for the EMAIL method it reads the
 * mailed code from `mfa.inbox`; for TOTP it generates one from `mfa.secret`.
 */
export async function loginAs(
  app: INestApplication,
  email: string,
  password = STRONG_PASSWORD,
  mfa: { secret?: string; inbox?: FakeEmailService } = {},
): Promise<LoginResult> {
  const http = request(app.getHttpServer());
  const res = await http.post('/api/v1/auth/login').send({ email, password }).expect(200);

  if (res.body.accessToken) {
    return {
      accessToken: res.body.accessToken,
      refreshCookie: refreshCookieOf(res),
      body: res.body,
    };
  }

  // MFA challenge path.
  const mfaToken = res.body.mfaToken as string;
  let code: string;
  if (res.body.mfaMethod === 'TOTP') {
    if (!mfa.secret) throw new Error('loginAs: TOTP challenge but no mfa.secret was provided');
    code = generateSync({ secret: mfa.secret });
  } else {
    if (!mfa.inbox) throw new Error('loginAs: email challenge but no mfa.inbox was provided');
    code = lastMailedCode(mfa.inbox, email);
  }
  const done = await http.post('/api/v1/auth/login/mfa').send({ mfaToken, code }).expect(200);

  return {
    accessToken: done.body.accessToken,
    refreshCookie: refreshCookieOf(done),
    mfaSecret: mfa.secret,
    body: done.body,
  };
}

/**
 * Perform step-up re-authentication and return the `stepup` cookie string to
 * attach (via `.set('Cookie', cookie)`) to a @StepUp-protected request.
 */
export async function stepUp(
  app: INestApplication,
  accessToken: string,
  password = STRONG_PASSWORD,
  mfaSecret?: string,
  // A TOTP code is accepted once: right after a sign-in, use the next window's.
  nextWindow = false,
): Promise<string> {
  const body: Record<string, string> = { password };
  if (mfaSecret) {
    body.code = generateSync({
      secret: mfaSecret,
      ...(nextWindow ? { epoch: Math.floor(Date.now() / 1000) + 30 } : {}),
    });
  }
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/step-up')
    .set(...bearer(accessToken))
    .send(body)
    .expect(200);
  const setCookie = res.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = setCookie?.find((c) => c.startsWith('stepup='));
  if (!cookie) throw new Error('stepUp: no stepup cookie returned');
  return cookie.split(';')[0];
}

/** Authorization header tuple for supertest `.set(...)`. */
export function bearer(token: string): [string, string] {
  return ['Authorization', `Bearer ${token}`];
}
