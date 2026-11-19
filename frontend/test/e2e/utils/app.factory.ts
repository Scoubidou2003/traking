import type { Server } from 'http';
import { container, type Token } from '@/server/core/di';
import { PrismaService } from '@/server/db/prisma';
import { EmailService } from '@/server/modules/email/email.service';
import { STORAGE_PROVIDER } from '@/server/modules/storage/storage.types';
import { SMS_PROVIDER } from '@/server/modules/sms/sms.types';
import { AuditService } from '@/server/modules/audit/audit.service';
import { setThrottleStore } from '@/server/http/throttle';
import { resetConfigForTests } from '@/server/config';
import { settle } from '@/server/core/events';
import { FakeEmailService, FakeSmsProvider, FakeStorageProvider } from './fakes';
import { resetData } from './db';
import { seedRbac } from './seed-rbac';
import { createNextApiServer } from './next-router';
import '@/server/providers';

/**
 * The e2e harness of the NestJS backend, re-targeted at the Next.js route
 * handlers: same fakes (email, SMS, storage), same disabled rate limit, same
 * database reset — so the very same specs run against the new implementation.
 */
export interface TestApp {
  getHttpServer(): Server;
  get<T>(token: Token<T>): T;
  close(): Promise<void>;
}

/** Specs and utilities were written against Nest's INestApplication. */
export type INestApplication = TestApp;

export interface TestContext {
  app: TestApp;
  prisma: PrismaService;
  email: FakeEmailService;
  sms: FakeSmsProvider;
  storage: FakeStorageProvider;
  reset: () => Promise<void>;
  close: () => Promise<void>;
}

export async function createTestApp(): Promise<TestContext> {
  process.env.AUDIT_ENABLED = 'true';
  process.env.API_VERSION = '1';
  resetConfigForTests();

  const email = new FakeEmailService();
  const sms = new FakeSmsProvider();
  const storage = new FakeStorageProvider();

  container.reset();
  container.override(EmailService, email as unknown as EmailService);
  container.override(STORAGE_PROVIDER, storage);
  container.override(SMS_PROVIDER, sms);
  // Rate limiting off, as in the backend suite: every request reports no prior hit.
  setThrottleStore({
    increment: async () => ({ totalHits: 0, timeToExpire: 0, isBlocked: false, timeToBlockExpire: 0 }),
  });

  const server = createNextApiServer();
  const prisma = container.get(PrismaService);
  await seedRbac(prisma);

  const flush = async () => {
    await settle();
    await container.get(AuditService).flush();
  };

  const app: TestApp = {
    getHttpServer: () => server,
    get: token => container.get(token),
    close: async () => {
      server.close();
    },
  };

  return {
    app,
    prisma,
    email,
    sms,
    storage,
    reset: async () => {
      // Background work (audit rows, event listeners) of the previous test
      // must not race the TRUNCATE.
      await flush();
      await resetData(prisma);
      email.reset();
      sms.reset();
    },
    close: async () => {
      await flush();
      await app.close();
    },
  };
}
