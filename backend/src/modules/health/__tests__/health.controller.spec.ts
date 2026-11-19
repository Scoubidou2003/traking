import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { HealthCheckService, MemoryHealthIndicator } from '@nestjs/terminus';
import { Response } from 'express';
import { HealthController } from '../health.controller';
import { DatabaseHealthIndicator } from '../indicators/database.health';
import { StorageHealthIndicator } from '../indicators/storage.health';
import { SmtpHealthIndicator } from '../indicators/smtp.health';
import { HEALTH_DEFAULTS } from '../../../config/configuration';

/** Stands in for the passthrough response; only `status` is ever touched. */
const responseStub = (): Response & { status: jest.Mock } =>
  ({ status: jest.fn() }) as unknown as Response & { status: jest.Mock };

describe('HealthController', () => {
  let module: TestingModule;
  let controller: HealthController;

  const health = { check: jest.fn() };
  const database = { isHealthy: jest.fn() };
  const storage = { isHealthy: jest.fn() };
  const smtp = { isHealthy: jest.fn() };
  const memory = { checkHeap: jest.fn(), checkRSS: jest.fn() };

  /** Runs the indicator thunks the controller handed to HealthCheckService. */
  const runRegisteredIndicators = async (): Promise<string[]> => {
    const [indicators] = health.check.mock.calls.at(-1) as [Array<() => unknown>];
    const results = await Promise.all(indicators.map((fn) => fn()));
    return results.flatMap((result) => Object.keys(result as object));
  };

  beforeEach(async () => {
    database.isHealthy.mockResolvedValue({ database: { status: 'up' } });
    storage.isHealthy.mockResolvedValue({ storage: { status: 'up' } });
    smtp.isHealthy.mockResolvedValue({ smtp: { status: 'up' } });
    memory.checkHeap.mockResolvedValue({ memory_heap: { status: 'up' } });
    memory.checkRSS.mockResolvedValue({ memory_rss: { status: 'up' } });
    health.check.mockResolvedValue({ status: 'ok', info: {}, error: {}, details: {} });

    module = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        { provide: HealthCheckService, useValue: health },
        { provide: DatabaseHealthIndicator, useValue: database },
        { provide: StorageHealthIndicator, useValue: storage },
        { provide: SmtpHealthIndicator, useValue: smtp },
        { provide: MemoryHealthIndicator, useValue: memory },
        // Assert against the exported constant, never a copied literal.
        {
          provide: ConfigService,
          useValue: { get: () => ({ enabled: true, ...HEALTH_DEFAULTS }) },
        },
      ],
    }).compile();

    controller = module.get(HealthController);
  });

  afterEach(async () => {
    await module?.close();
    jest.clearAllMocks();
  });

  describe('live', () => {
    it('checks process memory only', async () => {
      await controller.live(responseStub());
      await expect(runRegisteredIndicators()).resolves.toEqual(['memory_heap', 'memory_rss']);
    });

    // The property most likely to regress silently when someone adds a check:
    // a failing dependency must never convince an orchestrator to restart.
    it('touches no external service', async () => {
      await controller.live(responseStub());
      await runRegisteredIndicators();

      expect(database.isHealthy).not.toHaveBeenCalled();
      expect(storage.isHealthy).not.toHaveBeenCalled();
      expect(smtp.isHealthy).not.toHaveBeenCalled();
    });

    it('takes its heap and rss ceilings from config, not from literals', async () => {
      await controller.live(responseStub());
      await runRegisteredIndicators();

      expect(memory.checkHeap).toHaveBeenCalledWith('memory_heap', HEALTH_DEFAULTS.heapBytes);
      expect(memory.checkRSS).toHaveBeenCalledWith('memory_rss', HEALTH_DEFAULTS.rssBytes);
    });
  });

  describe('ready', () => {
    it('checks the critical dependency only', async () => {
      await controller.ready(responseStub());
      await expect(runRegisteredIndicators()).resolves.toEqual(['database']);
    });

    // Optional dependencies in readiness pull healthy instances out of the LB.
    it('carries no optional dependency', async () => {
      await controller.ready(responseStub());
      await runRegisteredIndicators();

      expect(storage.isHealthy).not.toHaveBeenCalled();
      expect(smtp.isHealthy).not.toHaveBeenCalled();
    });

    it('bounds the database ping with the configured timeout', async () => {
      await controller.ready(responseStub());
      await runRegisteredIndicators();

      expect(database.isHealthy).toHaveBeenCalledWith('database', HEALTH_DEFAULTS.dbTimeoutMs);
    });
  });

  describe('check', () => {
    it('registers every indicator, critical and optional', async () => {
      await controller.check(responseStub());
      await expect(runRegisteredIndicators()).resolves.toEqual([
        'database',
        'memory_heap',
        'memory_rss',
        'storage',
        'smtp',
      ]);
    });

    it('passes the configured timeout and cache window to the smtp probe', async () => {
      await controller.check(responseStub());
      await runRegisteredIndicators();

      expect(smtp.isHealthy).toHaveBeenCalledWith('smtp', {
        timeoutMs: HEALTH_DEFAULTS.smtpTimeoutMs,
        cacheMs: HEALTH_DEFAULTS.smtpCacheMs,
      });
      expect(storage.isHealthy).toHaveBeenCalledWith('storage', HEALTH_DEFAULTS.storageTimeoutMs);
    });
  });

  describe('response shape', () => {
    it('returns status and details only, never the duplicated info/error halves', async () => {
      const details = { database: { status: 'up' } };
      health.check.mockResolvedValue({ status: 'ok', info: details, error: {}, details });

      await expect(controller.ready(responseStub())).resolves.toEqual({ status: 'ok', details });
    });

    // The down path must not throw, or the global AllExceptionsFilter rewrites
    // the body and the 503 comes back shaped differently from the 200.
    it('answers 503 in the same two keys when an indicator is down', async () => {
      const details = { database: { status: 'down', message: 'server unreachable' } };
      health.check.mockRejectedValue(
        new ServiceUnavailableException({ status: 'error', info: {}, error: details, details }),
      );
      const res = responseStub();

      await expect(controller.ready(res)).resolves.toEqual({ status: 'error', details });
      expect(res.status).toHaveBeenCalledWith(503);
    });

    it('rethrows a non-Terminus failure so the global filter can answer 500', async () => {
      const bug = new TypeError('indicator blew up');
      health.check.mockRejectedValue(bug);

      await expect(controller.check(responseStub())).rejects.toThrow(bug);
    });
  });
});
