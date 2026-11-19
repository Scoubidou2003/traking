import { HealthCheckError } from '@/server/modules/health/terminus';
import { StorageHealthIndicator } from '@/server/modules/health/indicators/storage.health';
import { StorageProvider } from '@/server/modules/storage/storage.types';
import { LoggerService } from '@/server/logging/logger';

const loggerStub = {
  error: jest.fn(),
  warn: jest.fn(),
  log: jest.fn(),
} as unknown as LoggerService;

const build = (ping: jest.Mock): StorageHealthIndicator =>
  new StorageHealthIndicator({ ping } as unknown as StorageProvider, loggerStub);

const causesOf = async (promise: Promise<unknown>): Promise<Record<string, any>> => {
  try {
    await promise;
    throw new Error('expected the indicator to report down');
  } catch (error) {
    expect(error).toBeInstanceOf(HealthCheckError);
    return (error as HealthCheckError).causes as Record<string, any>;
  }
};

describe('StorageHealthIndicator', () => {
  afterEach(() => jest.clearAllMocks());

  it('reports up when HeadBucket succeeds', async () => {
    const result = await build(jest.fn().mockResolvedValue(undefined)).isHealthy('storage', 500);

    expect(result.storage.status).toBe('up');
    expect(result.storage.responseTime).toEqual(expect.any(Number));
  });

  it('reports down with a safe message mapped from the AWS error name', async () => {
    const error = Object.assign(new Error('Forbidden'), { name: 'Forbidden' });
    const causes = await causesOf(
      build(jest.fn().mockRejectedValue(error)).isHealthy('storage', 500),
    );

    expect(causes.storage.status).toBe('down');
    expect(causes.storage.message).toBe('access denied');
  });

  it('does not leak the bucket endpoint into the response', async () => {
    const error = Object.assign(
      new Error('getaddrinfo ENOTFOUND my-private-bucket.s3.eu-west-3.amazonaws.com'),
      { code: 'ENOTFOUND' },
    );
    const causes = await causesOf(
      build(jest.fn().mockRejectedValue(error)).isHealthy('storage', 500),
    );

    expect(JSON.stringify(causes)).not.toContain('my-private-bucket');
  });

  it('bounds a hanging HeadBucket with the configured timeout', async () => {
    const causes = await causesOf(
      build(jest.fn().mockReturnValue(new Promise(() => {}))).isHealthy('storage', 150),
    );

    expect(causes.storage.message).toContain('timed out after 150ms');
  });
});
