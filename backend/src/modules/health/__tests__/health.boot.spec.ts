import { INestApplication } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TerminusModule } from '@nestjs/terminus';
import request from 'supertest';
import { Server } from 'http';
import configuration from '../../../config/configuration';
import { AllExceptionsFilter } from '../../../common/filters/http-exception.filter';
import { LoggerService } from '../../../common/logging/logger.service';
import { PrismaService } from '../../database/prisma.service';
import { EmailService } from '../../email/email.service';
import { STORAGE_PROVIDER } from '../../storage/storage.types';
import { HealthController } from '../health.controller';
import { DatabaseHealthIndicator } from '../indicators/database.health';
import { SmtpHealthIndicator } from '../indicators/smtp.health';
import { StorageHealthIndicator } from '../indicators/storage.health';

interface HealthBody {
  status: string;
  details: Record<string, { status: string; message?: string }>;
}

const loggerStub = { error: jest.fn(), warn: jest.fn(), log: jest.fn(), logWithMeta: jest.fn() };

/**
 * Wiring layer. The controller + indicator specs pass happily while the routes
 * 404, the ConfigModule is missing `load`, or a provider is unregistered — only
 * booting real Nest DI and hitting the routes over HTTP catches that.
 *
 * The project's real global AllExceptionsFilter is registered on purpose: this
 * is the only layer that shows what a 503 actually looks like on the wire.
 */
describe('Health routes (boot)', () => {
  let app: INestApplication;
  const queryRaw = jest.fn().mockResolvedValue([{ '?column?': 1 }]);
  const storagePing = jest.fn().mockResolvedValue(undefined);
  const verifyConnection = jest.fn().mockResolvedValue(undefined);

  beforeAll(async () => {
    // configuration() requires API_VERSION and DATABASE_URL to be present.
    process.env.API_VERSION ??= '1';
    process.env.DATABASE_URL ??= 'postgresql://user:pass@localhost:5432/db?schema=public';

    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, load: [configuration] }), TerminusModule],
      controllers: [HealthController],
      providers: [
        DatabaseHealthIndicator,
        StorageHealthIndicator,
        SmtpHealthIndicator,
        { provide: PrismaService, useValue: { $queryRaw: queryRaw } },
        { provide: STORAGE_PROVIDER, useValue: { ping: storagePing } },
        { provide: EmailService, useValue: { verifyConnection } },
        { provide: LoggerService, useValue: loggerStub },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
        ConfigService,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  const server = (): Server => app.getHttpServer() as Server;

  it('GET /health/live answers 200 and registers only the memory indicators', async () => {
    const res = await request(server()).get('/health/live').expect(200);
    const body = res.body as HealthBody;

    expect(body.status).toBe('ok');
    expect(Object.keys(body.details).sort()).toEqual(['memory_heap', 'memory_rss']);
  });

  it('GET /health/live does not touch the database', async () => {
    queryRaw.mockClear();
    await request(server()).get('/health/live').expect(200);

    expect(queryRaw).not.toHaveBeenCalled();
  });

  it('GET /health/ready answers 200 and checks the database', async () => {
    const res = await request(server()).get('/health/ready').expect(200);
    const body = res.body as HealthBody;

    expect(body.status).toBe('ok');
    expect(Object.keys(body.details)).toEqual(['database']);
  });

  it('GET /health answers 200 with every indicator', async () => {
    const res = await request(server()).get('/health').expect(200);
    const body = res.body as HealthBody;

    expect(Object.keys(body.details).sort()).toEqual([
      'database',
      'memory_heap',
      'memory_rss',
      'smtp',
      'storage',
    ]);
  });

  it('returns only status and details — never the duplicated info/error halves', async () => {
    const res = await request(server()).get('/health/ready').expect(200);

    expect(Object.keys(res.body as object).sort()).toEqual(['details', 'status']);
  });

  describe('when the database is down', () => {
    beforeAll(() => {
      queryRaw.mockRejectedValue(
        Object.assign(new Error("Can't reach database server at `db.internal:5432`"), {
          code: 'P1001',
        }),
      );
    });

    afterAll(() => {
      queryRaw.mockResolvedValue([{ '?column?': 1 }]);
    });

    // With the real global filter registered, this is the assertion that
    // catches a filter rewriting the health payload.
    it('answers 503 in the same shape as the 200, redacted', async () => {
      const res = await request(server()).get('/health/ready').expect(503);
      const body = res.body as HealthBody;

      expect(Object.keys(body).sort()).toEqual(['details', 'status']);
      expect(body.status).toBe('error');
      expect(body.details.database.status).toBe('down');
      expect(body.details.database.message).toBe('server unreachable');
      expect(JSON.stringify(body)).not.toContain('db.internal');
    });

    it('keeps liveness green — a database outage must not trigger a restart', async () => {
      await request(server()).get('/health/live').expect(200);
    });
  });
});
