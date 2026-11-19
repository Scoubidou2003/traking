import { HealthCheckError } from '@/server/modules/health/terminus';
import { DatabaseHealthIndicator } from '@/server/modules/health/indicators/database.health';
import { PrismaService } from '@/server/db/prisma';
import { LoggerService } from '@/server/logging/logger';

const loggerStub = {
  error: jest.fn(),
  warn: jest.fn(),
  log: jest.fn(),
} as unknown as LoggerService;

const build = (queryRaw: jest.Mock): DatabaseHealthIndicator =>
  new DatabaseHealthIndicator({ $queryRaw: queryRaw } as unknown as PrismaService, loggerStub);

/** Terminus 10 signals failure by throwing; unwrap the causes payload. */
const causesOf = async (promise: Promise<unknown>): Promise<Record<string, any>> => {
  try {
    await promise;
    throw new Error('expected the indicator to report down');
  } catch (error) {
    expect(error).toBeInstanceOf(HealthCheckError);
    return (error as HealthCheckError).causes as Record<string, any>;
  }
};

describe('DatabaseHealthIndicator', () => {
  afterEach(() => jest.clearAllMocks());

  it('reports up when SELECT 1 succeeds', async () => {
    const result = await build(jest.fn().mockResolvedValue([{ '?column?': 1 }])).isHealthy(
      'database',
      500,
    );

    expect(result.database.status).toBe('up');
    // responseTime on the up path too: a 900ms SELECT 1 is the signal you want
    // before it becomes a timeout.
    expect(result.database.responseTime).toEqual(expect.any(Number));
  });

  it('reports down with a safe message mapped from the driver code', async () => {
    const error = Object.assign(new Error("Can't reach database server"), { code: 'P1001' });
    const causes = await causesOf(
      build(jest.fn().mockRejectedValue(error)).isHealthy('database', 500),
    );

    expect(causes.database.status).toBe('down');
    expect(causes.database.message).toBe('server unreachable');
  });

  it('does not leak the database host into the response', async () => {
    const error = Object.assign(new Error("Can't reach database server at `db.internal:5432`"), {
      code: 'P1001',
    });
    const causes = await causesOf(
      build(jest.fn().mockRejectedValue(error)).isHealthy('database', 500),
    );

    // The exact-message assertion alone would still pass if the host leaked
    // into another field.
    expect(JSON.stringify(causes)).not.toContain('db.internal');
  });

  it('bounds a hanging query with the configured timeout', async () => {
    const causes = await causesOf(
      build(jest.fn().mockReturnValue(new Promise(() => {}))).isHealthy('database', 150),
    );

    expect(causes.database.status).toBe('down');
    expect(causes.database.message).toContain('timed out after 150ms');
  });
});
