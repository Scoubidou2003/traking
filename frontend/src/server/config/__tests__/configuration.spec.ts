import configuration from '@/server/config/configuration';

/**
 * Covers the `AUDIT_ENABLED` switch: the audit trail is a production concern by
 * default, and the env var is the explicit override in either direction. The
 * accepted *values* are validated separately in `env.validation.spec.ts`.
 */
describe('configuration — audit.enabled', () => {
  const ORIGINAL_ENV = process.env;

  beforeEach(() => {
    process.env = {
      ...ORIGINAL_ENV,
      DATABASE_URL: 'postgresql://x',
      API_VERSION: '1',
      JWT_SECRET: 's'.repeat(40),
      JWT_REFRESH_SECRET: 'r'.repeat(40),
      MFA_ENCRYPTION_KEY: 'm'.repeat(40),
    };
    delete process.env.AUDIT_ENABLED;
    delete process.env.APP_ENV;
    delete (process.env as Record<string, string | undefined>).NODE_ENV;
  });

  afterAll(() => {
    process.env = ORIGINAL_ENV;
  });

  const auditEnabled = () => configuration().audit.enabled;

  describe('unset — production only', () => {
    it('is enabled in production', () => {
      process.env.APP_ENV = 'production';
      expect(auditEnabled()).toBe(true);
    });

    it('falls back to NODE_ENV=production when APP_ENV is absent', () => {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      expect(auditEnabled()).toBe(true);
    });

    it.each(['development', 'staging'])('is disabled in %s', (appEnv) => {
      process.env.APP_ENV = appEnv;
      expect(auditEnabled()).toBe(false);
    });

    it('is disabled when no environment is declared at all', () => {
      expect(auditEnabled()).toBe(false);
    });

    it('treats an empty value as unset', () => {
      process.env.APP_ENV = 'production';
      process.env.AUDIT_ENABLED = '';
      expect(auditEnabled()).toBe(true);
    });
  });

  describe('explicit override', () => {
    it("'true' enables the trail outside production", () => {
      process.env.APP_ENV = 'development';
      process.env.AUDIT_ENABLED = 'true';
      expect(auditEnabled()).toBe(true);
    });

    it("'false' disables the trail in production", () => {
      process.env.APP_ENV = 'production';
      process.env.AUDIT_ENABLED = 'false';
      expect(auditEnabled()).toBe(false);
    });
  });
});

/**
 * The versioned route base path. `API_VERSION` is hard-required (no default) and
 * normalised, because NestJS re-adds the `v` when building the URI — a raw `v1`
 * would otherwise serve `/api/vv1`.
 */
describe('configuration — app.apiVersion / app.apiBasePath', () => {
  const ORIGINAL_ENV = process.env;

  beforeEach(() => {
    process.env = {
      ...ORIGINAL_ENV,
      DATABASE_URL: 'postgresql://x',
      JWT_SECRET: 's'.repeat(40),
      JWT_REFRESH_SECRET: 'r'.repeat(40),
      MFA_ENCRYPTION_KEY: 'm'.repeat(40),
    };
    delete process.env.API_PREFIX;
  });

  afterAll(() => {
    process.env = ORIGINAL_ENV;
  });

  it('throws when API_VERSION is missing', () => {
    delete process.env.API_VERSION;
    expect(() => configuration()).toThrow(/Missing required environment variable: API_VERSION/);
  });

  it('throws when API_VERSION is blank', () => {
    process.env.API_VERSION = '   ';
    expect(() => configuration()).toThrow(/Missing required environment variable: API_VERSION/);
  });

  it.each([
    ['1', '1'],
    ['v1', '1'],
    ['V2', '2'],
    [' 3 ', '3'],
  ])('normalises API_VERSION=%p to %p', (raw, expected) => {
    process.env.API_VERSION = raw;
    expect(configuration().app.apiVersion).toBe(expected);
  });

  it('builds the base path from the prefix and the version', () => {
    process.env.API_VERSION = 'v2';
    process.env.API_PREFIX = 'gateway';
    expect(configuration().app.apiBasePath).toBe('gateway/v2');
  });

  it('defaults the prefix to `api`', () => {
    process.env.API_VERSION = '1';
    expect(configuration().app.apiBasePath).toBe('api/v1');
  });
});
