import type { StringValue } from 'ms';
import { randomBytes } from 'crypto';

export interface DatabaseConfig {
  url: string;
}

/**
 * A `ms`-style duration spec (`'15m'`, `'7d'`, `'30 days'`). `@nestjs/jwt` v11
 * types `signOptions.expiresIn` as this template literal union rather than a
 * bare `string`, so the JWT lifetimes are declared with it here and the type
 * flows unbroken from config to `JwtModule`.
 */
export type DurationSpec = StringValue;

export interface JwtConfig {
  secret: string;
  expiresIn: DurationSpec;
  refreshSecret: string;
  refreshExpiresIn: DurationSpec;
  /** Shorter refresh lifetime for privileged sessions (rank >= STAFF_RANK). */
  privilegedRefreshExpiresIn: DurationSpec;
}

export interface AppConfig {
  nodeEnv: string;
  appEnv: 'development' | 'staging' | 'production';
  port: number;
  apiPrefix: string;
  /**
   * Major API version every route is served under (URI versioning), normalised
   * to digits only — `API_VERSION=v1` and `API_VERSION=1` both yield `'1'`.
   * Required in every environment (see `env.validation.ts`).
   */
  apiVersion: string;
  /**
   * Full route base path — prefix + version, no leading slash (e.g. `api/v1`).
   * Single source of truth for the `v` in the versioned URI, so bootstrap code,
   * logs and docs never re-derive it.
   */
  apiBasePath: string;
  frontendUrl: string;
  /** Reverse-proxy hop count for Express `trust proxy` (0 = don't trust). */
  trustProxyHops: number;
  forceHttps: boolean;
}

export interface CorsConfig {
  origin: string | string[];
}

export interface ThrottleConfig {
  ttl: number;
  limit: number;
}

export interface LoggingConfig {
  level: string;
  fileEnabled: boolean;
  filePath: string;
  dbEnabled: boolean;
}

export interface AuditConfig {
  /**
   * Master switch for audit-trail **writes**. When false, `AuditService.log()`
   * accepts and drops every entry — callers (interceptor, listener, services)
   * stay untouched. Reads (`GET /admin/audit`) are never gated.
   */
  enabled: boolean;
}

/**
 * Tunables for the health module. Thresholds live here rather than as literals
 * in the controller so an instance running with a larger heap, or behind a
 * slower database, can be adjusted without shipping new code.
 *
 * See src/modules/health/README.md.
 */
export interface HealthCheckConfig {
  enabled: boolean;
  /** Heap ceiling in bytes before `memory_heap` reports down. */
  heapBytes: number;
  /** Resident set ceiling in bytes before `memory_rss` reports down. */
  rssBytes: number;
  /** Budget for the `SELECT 1` round-trip against PostgreSQL. */
  dbTimeoutMs: number;
  /** Budget for the S3 HeadBucket round-trip. */
  storageTimeoutMs: number;
  /** Budget for the SMTP connect + authenticate round-trip. */
  smtpTimeoutMs: number;
  /** How long an SMTP verdict is reused before the provider is dialled again. */
  smtpCacheMs: number;
}

/**
 * Defaults, exported so the health specs assert against this constant rather
 * than a copied literal — a threshold change then cannot silently break a test.
 *
 * The heap/RSS ceilings are deliberately not the ~150MB a fresh Nest app needs:
 * with Prisma, winston transports and the AWS SDK loaded, a healthy process
 * sits well above that and a low ceiling flaps every monitor pointed at it.
 */
export const HEALTH_DEFAULTS: Omit<HealthCheckConfig, 'enabled'> = {
  heapBytes: 512 * 1024 * 1024,
  rssBytes: 768 * 1024 * 1024,
  dbTimeoutMs: 1500,
  storageTimeoutMs: 2000,
  smtpTimeoutMs: 5000,
  smtpCacheMs: 60_000,
};

/**
 * `Number(undefined)` is NaN and `Number('')` is 0 — an unset or blank env var
 * must fall back, not silently set a threshold of zero.
 */
const toNumber = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(parsed) ? parsed : fallback;
};

export interface SwaggerConfig {
  enabled: boolean;
  path: string;
}

export interface SentryConfig {
  dsn: string;
  enabled: boolean;
  tracesSampleRate: number;
  profilesSampleRate: number;
  environment: string;
  release: string;
  debug: boolean;
}

export interface MonitoringConfig {
  enableMetrics: boolean;
  enableTracing: boolean;
  enableProfiling: boolean;
}

export interface SecurityConfig {
  bcryptRounds: number;
  emailVerificationTtlMinutes: number;
  passwordResetTtlMinutes: number;
  loginLockoutThreshold: number;
  /** Duration of the first lock; each consecutive lock doubles it. */
  loginLockoutDurationMinutes: number;
  /** Ceiling for the escalating lock duration. */
  loginLockoutMaxDurationMinutes: number;
  verificationCodeLength: number;
  loginOtpTtlMinutes: number;
  /**
   * TTL (ms) for the per-request RBAC resolution cache. 0 = disabled (default),
   * preserving immediate revocation. A small value (e.g. 30000) trades up to
   * that staleness for fewer per-request RBAC queries. Use only single-instance
   * or accept cross-instance staleness bounded by the TTL.
   */
  rbacCacheTtlMs: number;
  /**
   * Key used to encrypt TOTP secrets at rest (AES-256-GCM). Any passphrase is
   * accepted (hashed to 32 bytes). Required in staging/production if any
   * privileged user enrols; a dev-only default keeps local flows frictionless.
   */
  mfaEncryptionKey: string;
  /**
   * Force 2FA on privileged roles (rank >= STAFF_RANK). Off by default: MFA is
   * opt-in for everyone, and accounts that opt in get emailed codes unless they
   * switch to an authenticator app. When on, a forced user who never opted in
   * is challenged with an emailed code.
   */
  mfaRequiredForPrivileged: boolean;
  /** Lifetime (minutes) of an emailed 2FA code. */
  mfaEmailCodeTtlMinutes: number;
  /** Lifetime (minutes) of a step-up re-auth token for sensitive operations. */
  stepUpTtlMinutes: number;
  /**
   * Optional IP/CIDR allowlist for SYSTEM (platform operator) sessions. When
   * non-empty, SYSTEM users may only call the API from a listed address.
   */
  systemAdminIpAllowlist: string[];
}

export interface AwsConfig {
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
  bucketName: string;
}

export interface EmailConfig {
  provider: 'smtp' | 'ses' | 'sendgrid';
  from: string;
  fromName: string;
  smtp: {
    host: string;
    port: number;
    secure: boolean;
    auth: {
      user: string;
      pass: string;
    };
  };
  ses: {
    region: string;
    accessKeyId: string;
    secretAccessKey: string;
  };
  sendgrid: {
    apiKey: string;
  };
  previewMode: boolean;
  /**
   * Platform team's inbox: every message of the public contact form is
   * forwarded there (empty: stored in the app only, no email).
   */
  contactInbox: string;
}

export interface I18nConfig {
  defaultLanguage: string;
  fallbackLanguage: string;
  supportedLanguages: string[];
}

export interface Configuration {
  database: DatabaseConfig;
  jwt: JwtConfig;
  app: AppConfig;
  cors: CorsConfig;
  throttle: ThrottleConfig;
  logging: LoggingConfig;
  audit: AuditConfig;
  healthCheck: HealthCheckConfig;
  swagger: SwaggerConfig;
  sentry: SentryConfig;
  monitoring: MonitoringConfig;
  security: SecurityConfig;
  aws: AwsConfig;
  email: EmailConfig;
  i18n: I18nConfig;
}

/**
 * Validates that a required environment variable is present
 * @param key - The environment variable key
 * @param value - The environment variable value
 * @throws Error if the value is missing or empty
 */
const testSecrets = new Map<string, string>();

/**
 * Secrets are never hardcoded. Outside the test suite a missing secret is a
 * startup error (validateEnv); under NODE_ENV=test a random value, stable for
 * the process, keeps the suite self-contained.
 */
function testOnlySecret(key: string): string {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error(`${key} is required — set it in .env (e.g. openssl rand -hex 32).`);
  }
  if (!testSecrets.has(key)) testSecrets.set(key, randomBytes(32).toString('hex'));
  return testSecrets.get(key)!;
}

function requireEnv(key: string, value: string | undefined): string {
  if (!value || value.trim() === '') {
    throw new Error(
      `Missing required environment variable: ${key}\n` +
        `Please set ${key} in your .env file or environment.`,
    );
  }
  return value;
}

/**
 * Normalises `API_VERSION` to the bare major number NestJS expects as
 * `defaultVersion`: it re-adds the `v` itself when building the URI, so `v1`
 * would otherwise be served as `/api/vv1`. Format is enforced by `validateEnv`.
 */
function normalizeApiVersion(value: string): string {
  return value.trim().replace(/^v/i, '');
}

const configuration = (): Configuration => {
  const appEnv = (process.env.APP_ENV || process.env.NODE_ENV || 'development') as
    'development' | 'staging' | 'production';

  const apiPrefix = process.env.API_PREFIX || 'api';
  // Explicit, not defaulted: the version is part of every public route.
  const apiVersion = normalizeApiVersion(requireEnv('API_VERSION', process.env.API_VERSION));

  return {
    database: {
      url: requireEnv('DATABASE_URL', process.env.DATABASE_URL),
    },
    jwt: {
      // Required (min 32 chars) outside tests — enforced at startup by
      // validateEnv. No secret is ever written in the source: the test suite
      // alone gets a random per-process value when none is configured.
      secret: process.env.JWT_SECRET || testOnlySecret('JWT_SECRET'),
      expiresIn: (process.env.JWT_EXPIRES_IN || '15m') as DurationSpec,
      refreshSecret: process.env.JWT_REFRESH_SECRET || testOnlySecret('JWT_REFRESH_SECRET'),
      refreshExpiresIn: (process.env.JWT_REFRESH_EXPIRES_IN || '7d') as DurationSpec,
      privilegedRefreshExpiresIn: (process.env.JWT_PRIVILEGED_REFRESH_EXPIRES_IN ||
        '1d') as DurationSpec,
    },
    app: {
      nodeEnv: process.env.NODE_ENV || 'development',
      appEnv,
      port: parseInt(process.env.PORT || '3000', 10),
      apiPrefix,
      apiVersion,
      apiBasePath: `${apiPrefix}/v${apiVersion}`,
      frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
      trustProxyHops: parseInt(process.env.TRUST_PROXY_HOPS || '0', 10),
      // Plain-HTTP requests are redirected (GET/HEAD) or refused; on by default
      // in staging/production.
      forceHttps:
        process.env.FORCE_HTTPS === 'true' ||
        (process.env.FORCE_HTTPS !== 'false' &&
          appEnv !== 'development' &&
          process.env.NODE_ENV !== 'test'),
    },
    cors: {
      origin: process.env.CORS_ORIGIN
        ? process.env.CORS_ORIGIN.split(',').map((origin) => origin.trim())
        : ['http://localhost:3000', 'http://localhost:3001'],
    },
    throttle: {
      ttl: parseInt(process.env.THROTTLE_TTL || '60', 10),
      limit: parseInt(process.env.THROTTLE_LIMIT || '100', 10),
    },
    logging: {
      level: process.env.LOG_LEVEL || 'info',
      fileEnabled: process.env.LOG_FILE_ENABLED === 'true',
      filePath: process.env.LOG_FILE_PATH || 'logs/application.log',
      dbEnabled: process.env.LOG_DB_ENABLED === 'true',
    },
    audit: {
      // Production-only by default: the trail costs a row per audited action
      // plus the name-resolution queries, which is noise in dev/test. Set
      // AUDIT_ENABLED explicitly ('true' / 'false') to force it in any env —
      // env.validation rejects any other value so a typo can never silently
      // switch the trail off in production.
      enabled:
        process.env.AUDIT_ENABLED === undefined || process.env.AUDIT_ENABLED === ''
          ? appEnv === 'production'
          : process.env.AUDIT_ENABLED === 'true',
    },
    healthCheck: {
      enabled: process.env.HEALTH_CHECK_ENABLED !== 'false',
      heapBytes:
        toNumber(process.env.HEALTH_MEMORY_HEAP_MB, HEALTH_DEFAULTS.heapBytes / (1024 * 1024)) *
        1024 *
        1024,
      rssBytes:
        toNumber(process.env.HEALTH_MEMORY_RSS_MB, HEALTH_DEFAULTS.rssBytes / (1024 * 1024)) *
        1024 *
        1024,
      dbTimeoutMs: toNumber(process.env.HEALTH_DB_TIMEOUT_MS, HEALTH_DEFAULTS.dbTimeoutMs),
      storageTimeoutMs: toNumber(
        process.env.HEALTH_STORAGE_TIMEOUT_MS,
        HEALTH_DEFAULTS.storageTimeoutMs,
      ),
      smtpTimeoutMs: toNumber(process.env.HEALTH_SMTP_TIMEOUT_MS, HEALTH_DEFAULTS.smtpTimeoutMs),
      smtpCacheMs: toNumber(process.env.HEALTH_SMTP_CACHE_MS, HEALTH_DEFAULTS.smtpCacheMs),
    },
    swagger: {
      // The API map is not published in production unless explicitly enabled.
      enabled:
        process.env.SWAGGER_ENABLED === 'true' ||
        (process.env.SWAGGER_ENABLED !== 'false' && appEnv !== 'production'),
      path: process.env.SWAGGER_PATH || 'docs',
    },
    sentry: {
      dsn: process.env.SENTRY_DSN || '',
      // Only enable Sentry in dev and staging based on APP_ENV
      enabled:
        process.env.SENTRY_ENABLED === 'true' &&
        (appEnv === 'development' || appEnv === 'staging') &&
        !!process.env.SENTRY_DSN,
      tracesSampleRate: parseFloat(process.env.SENTRY_TRACES_SAMPLE_RATE || '0.1'),
      profilesSampleRate: parseFloat(process.env.SENTRY_PROFILES_SAMPLE_RATE || '0.1'),
      environment: process.env.SENTRY_ENVIRONMENT || appEnv,
      release: process.env.SENTRY_RELEASE || `nestjs-starter@${process.env.npm_package_version}`,
      debug: process.env.SENTRY_DEBUG === 'true',
    },
    monitoring: {
      enableMetrics: process.env.ENABLE_METRICS === 'true',
      enableTracing: process.env.ENABLE_TRACING === 'true',
      enableProfiling: process.env.ENABLE_PROFILING === 'true',
    },
    security: {
      bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS || '12', 10),
      emailVerificationTtlMinutes: parseInt(process.env.EMAIL_VERIFICATION_TTL_MINUTES || '15', 10),
      passwordResetTtlMinutes: parseInt(process.env.PASSWORD_RESET_TTL_MINUTES || '60', 10),
      loginLockoutThreshold: parseInt(process.env.LOGIN_LOCKOUT_THRESHOLD || '5', 10),
      loginLockoutDurationMinutes: parseInt(process.env.LOGIN_LOCKOUT_DURATION_MINUTES || '15', 10),
      loginLockoutMaxDurationMinutes: parseInt(
        process.env.LOGIN_LOCKOUT_MAX_DURATION_MINUTES || '60',
        10,
      ),
      verificationCodeLength: parseInt(process.env.VERIFICATION_CODE_LENGTH || '6', 10),
      loginOtpTtlMinutes: parseInt(process.env.LOGIN_OTP_TTL_MINUTES || '5', 10),
      rbacCacheTtlMs: parseInt(process.env.RBAC_CACHE_TTL_MS || '0', 10),
      mfaEncryptionKey: process.env.MFA_ENCRYPTION_KEY || testOnlySecret('MFA_ENCRYPTION_KEY'),
      mfaRequiredForPrivileged: process.env.MFA_REQUIRED_FOR_PRIVILEGED === 'true',
      mfaEmailCodeTtlMinutes: parseInt(process.env.MFA_EMAIL_CODE_TTL_MINUTES || '10', 10),
      stepUpTtlMinutes: parseInt(process.env.STEP_UP_TTL_MINUTES || '10', 10),
      systemAdminIpAllowlist: (process.env.SYSTEM_ADMIN_IP_ALLOWLIST || '')
        .split(',')
        .map((ip) => ip.trim())
        .filter((ip) => ip.length > 0),
    },
    aws: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
      region: process.env.AWS_REGION || 'us-east-1',
      bucketName: process.env.AWS_S3_BUCKET_NAME || '',
    },
    email: {
      provider: (process.env.EMAIL_PROVIDER || 'smtp') as 'smtp' | 'ses' | 'sendgrid',
      from: process.env.EMAIL_FROM || 'noreply@example.com',
      fromName: process.env.EMAIL_FROM_NAME || 'NestJS Starter',
      smtp: {
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port: parseInt(process.env.SMTP_PORT || '587', 10),
        secure: process.env.SMTP_SECURE === 'true',
        auth: {
          user: process.env.SMTP_USER || '',
          pass: process.env.SMTP_PASS || '',
        },
      },
      ses: {
        region: process.env.AWS_SES_REGION || process.env.AWS_REGION || 'us-east-1',
        accessKeyId: process.env.AWS_SES_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID || '',
        secretAccessKey:
          process.env.AWS_SES_SECRET_ACCESS_KEY || process.env.AWS_SECRET_ACCESS_KEY || '',
      },
      sendgrid: {
        apiKey: process.env.SENDGRID_API_KEY || '',
      },
      // Preview (Ethereal test inbox) by default in development; an explicit
      // EMAIL_PREVIEW_MODE=false sends real mail even there (e.g. through Gmail).
      previewMode:
        process.env.EMAIL_PREVIEW_MODE === 'true' ||
        (process.env.EMAIL_PREVIEW_MODE !== 'false' && appEnv === 'development'),
      contactInbox: (process.env.CONTACT_INBOX_EMAIL || '').trim(),
    },
    i18n: {
      defaultLanguage: process.env.I18N_DEFAULT_LANGUAGE || 'en',
      fallbackLanguage: process.env.I18N_FALLBACK_LANGUAGE || 'en',
      supportedLanguages: process.env.I18N_SUPPORTED_LANGUAGES
        ? process.env.I18N_SUPPORTED_LANGUAGES.split(',').map((lang) => lang.trim())
        : ['en', 'fr'],
    },
  };
};

export default configuration;
