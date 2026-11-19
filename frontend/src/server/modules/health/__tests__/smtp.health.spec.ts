import { HealthCheckError } from '@/server/modules/health/terminus';
import { SmtpHealthIndicator } from '@/server/modules/health/indicators/smtp.health';
import { EmailService } from '@/server/modules/email/email.service';
import { LoggerService } from '@/server/logging/logger';

const loggerStub = {
  error: jest.fn(),
  warn: jest.fn(),
  log: jest.fn(),
} as unknown as LoggerService;

const build = (verifyConnection: jest.Mock): SmtpHealthIndicator =>
  new SmtpHealthIndicator({ verifyConnection } as unknown as EmailService, loggerStub);

const causesOf = async (promise: Promise<unknown>): Promise<Record<string, any>> => {
  try {
    await promise;
    throw new Error('expected the indicator to report down');
  } catch (error) {
    expect(error).toBeInstanceOf(HealthCheckError);
    return (error as HealthCheckError).causes as Record<string, any>;
  }
};

// cacheMs: 0 everywhere except the caching test, so the cases cannot observe
// each other's verdicts.
const NO_CACHE = { timeoutMs: 200, cacheMs: 0 };

describe('SmtpHealthIndicator', () => {
  afterEach(() => jest.clearAllMocks());

  it('reports up when verify succeeds', async () => {
    const result = await build(jest.fn().mockResolvedValue(undefined)).isHealthy('smtp', NO_CACHE);

    expect(result.smtp.status).toBe('up');
    expect(result.smtp.responseTime).toEqual(expect.any(Number));
  });

  it('reports down with a safe message mapped from the driver code', async () => {
    const error = Object.assign(new Error('Invalid login: 535 auth failed'), { code: 'EAUTH' });
    const causes = await causesOf(
      build(jest.fn().mockRejectedValue(error)).isHealthy('smtp', NO_CACHE),
    );

    expect(causes.smtp.status).toBe('down');
    expect(causes.smtp.message).toBe('authentication rejected');
  });

  it('does not leak the smtp host into the response', async () => {
    const error = Object.assign(new Error('getaddrinfo ENOTFOUND smtp.internal-mail.example'), {
      code: 'ENOTFOUND',
    });
    const causes = await causesOf(
      build(jest.fn().mockRejectedValue(error)).isHealthy('smtp', NO_CACHE),
    );

    expect(JSON.stringify(causes)).not.toContain('smtp.internal-mail.example');
  });

  it('bounds a hanging verify with the configured timeout', async () => {
    const causes = await causesOf(
      build(jest.fn().mockReturnValue(new Promise(() => {}))).isHealthy('smtp', {
        timeoutMs: 150,
        cacheMs: 0,
      }),
    );

    expect(causes.smtp.message).toContain('timed out after 150ms');
  });

  it('reuses a cached verdict instead of dialling the provider again', async () => {
    const verify = jest.fn().mockResolvedValue(undefined);
    const indicator = build(verify);
    const options = { timeoutMs: 200, cacheMs: 60_000 };

    await indicator.isHealthy('smtp', options);
    await indicator.isHealthy('smtp', options);

    expect(verify).toHaveBeenCalledTimes(1);
  });

  it('collapses concurrent probes onto a single dial', async () => {
    const verify = jest.fn().mockResolvedValue(undefined);
    const indicator = build(verify);

    await Promise.all([
      indicator.isHealthy('smtp', NO_CACHE),
      indicator.isHealthy('smtp', NO_CACHE),
      indicator.isHealthy('smtp', NO_CACHE),
    ]);

    expect(verify).toHaveBeenCalledTimes(1);
  });
});
