import 'reflect-metadata';
import { plainToInstance, Transform } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  ValidateIf,
  validateSync,
} from 'class-validator';

/**
 * Fail-fast environment validation
 * ---------------------------------
 * `validateEnv` is wired into `ConfigModule.forRoot({ validate })`, so it runs
 * once at startup — before any module initializes. If a required variable is
 * missing or malformed the process refuses to boot with a single, aggregated
 * error listing every problem at once, rather than failing deep inside a
 * request handler later.
 *
 * Strictness is env-aware (see {@link isProdLike}):
 *  - `DATABASE_URL` and `API_VERSION` are required in every environment.
 *  - Secrets and provider credentials are required only when the app runs in a
 *    "prod-like" environment (`APP_ENV`/`NODE_ENV` of `staging` or `production`).
 *    Development and test stay frictionless with the safe defaults baked into
 *    `configuration.ts`.
 */

export enum AppEnvironment {
  Development = 'development',
  Test = 'test',
  Staging = 'staging',
  Production = 'production',
}

export enum NodeEnvironment {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}

export enum EmailProvider {
  Smtp = 'smtp',
  Ses = 'ses',
  Sendgrid = 'sendgrid',
}

export enum SmsProviderName {
  Twilio = 'twilio',
  Null = 'null',
}

export enum StorageProviderName {
  S3 = 's3',
  /** Development / single node only — see LocalStorageProvider. */
  Local = 'local',
}

/**
 * Resolved deployment environment. `APP_ENV` wins over `NODE_ENV`, mirroring
 * the precedence in `configuration.ts`.
 */
function resolveAppEnv(env: EnvironmentVariables): string {
  return env.APP_ENV ?? env.NODE_ENV ?? 'development';
}

/** Every environment but the test suite must provide its own signing/encryption secrets. */
function secretsRequired(env: EnvironmentVariables): boolean {
  return (env.NODE_ENV ?? 'development') !== 'test';
}

/** True for `staging`/`production`, where secrets must be explicitly provided. */
function isProdLike(env: EnvironmentVariables): boolean {
  const appEnv = resolveAppEnv(env);
  return appEnv === AppEnvironment.Staging || appEnv === AppEnvironment.Production;
}

function isS3Required(env: EnvironmentVariables): boolean {
  return (
    isProdLike(env) && (env.STORAGE_PROVIDER ?? StorageProviderName.S3) === StorageProviderName.S3
  );
}

function isTwilioRequired(env: EnvironmentVariables): boolean {
  return isProdLike(env) && (env.SMS_PROVIDER ?? SmsProviderName.Twilio) === SmsProviderName.Twilio;
}

function emailProviderOf(env: EnvironmentVariables): string {
  return env.EMAIL_PROVIDER ?? EmailProvider.Smtp;
}

export class EnvironmentVariables {
  // --- Application -----------------------------------------------------------
  @IsOptional()
  @IsEnum(NodeEnvironment, {
    message: 'NODE_ENV must be one of: development, test, production',
  })
  NODE_ENV?: NodeEnvironment;

  @IsOptional()
  @IsEnum(AppEnvironment, {
    message: 'APP_ENV must be one of: development, test, staging, production',
  })
  APP_ENV?: AppEnvironment;

  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === '' ? undefined : Number(value)))
  @IsInt({ message: 'PORT must be an integer' })
  @Min(0)
  @Max(65535)
  PORT?: number;

  // --- API version (always required) ----------------------------------------
  // Every route is served under `/{API_PREFIX}/v{API_VERSION}` (URI versioning),
  // so the version is part of the public contract and must be stated explicitly
  // rather than silently defaulting. Both `1` and `v1` are accepted.
  @IsNotEmpty({
    message: 'API_VERSION is required (e.g. 1 or v1) — routes are served under /api/v{API_VERSION}',
  })
  @Matches(/^v?\d+$/i, {
    message: "API_VERSION must be a major version number, optionally 'v'-prefixed (e.g. 1, v1, 2)",
  })
  API_VERSION!: string;

  // --- Database (always required) -------------------------------------------
  @IsNotEmpty({ message: 'DATABASE_URL is required (e.g. postgresql://user:pass@host:5432/db)' })
  DATABASE_URL!: string;

  // --- Secrets (required everywhere but the test suite) ---------------------
  // Nothing is hardcoded: generate each one with `openssl rand -hex 32`.
  @ValidateIf(secretsRequired)
  @MinLength(32, { message: 'JWT_SECRET must be set to at least 32 characters' })
  JWT_SECRET?: string;

  @ValidateIf(secretsRequired)
  @MinLength(32, { message: 'JWT_REFRESH_SECRET must be set to at least 32 characters' })
  JWT_REFRESH_SECRET?: string;

  // Encrypts TOTP secrets at rest.
  @ValidateIf(secretsRequired)
  @MinLength(32, { message: 'MFA_ENCRYPTION_KEY must be set to at least 32 characters' })
  MFA_ENCRYPTION_KEY?: string;

  // Strict for the same reason as AUDIT_ENABLED: a typo must not silently
  // drop the privileged-role 2FA requirement.
  @IsOptional()
  @IsIn(['true', 'false', ''], {
    message: "MFA_REQUIRED_FOR_PRIVILEGED must be 'true' or 'false' (unset = false)",
  })
  MFA_REQUIRED_FOR_PRIVILEGED?: string;

  // --- Storage --------------------------------------------------------------
  @IsOptional()
  @IsEnum(StorageProviderName, { message: 'STORAGE_PROVIDER must be one of: s3, local' })
  STORAGE_PROVIDER?: StorageProviderName;

  // S3_BUCKET is required in prod-like envs unless the legacy AWS_S3_BUCKET_NAME is set.
  @ValidateIf(env => isS3Required(env) && !env.AWS_S3_BUCKET_NAME)
  @IsNotEmpty({
    message:
      'S3_BUCKET (or AWS_S3_BUCKET_NAME) is required when STORAGE_PROVIDER=s3 in staging/production',
  })
  S3_BUCKET?: string;

  @IsOptional()
  @IsString()
  AWS_S3_BUCKET_NAME?: string;

  @ValidateIf(env => isS3Required(env) && !env.AWS_ACCESS_KEY_ID)
  @IsNotEmpty({
    message:
      'S3_ACCESS_KEY_ID (or AWS_ACCESS_KEY_ID) is required when STORAGE_PROVIDER=s3 in staging/production',
  })
  S3_ACCESS_KEY_ID?: string;

  @IsOptional()
  @IsString()
  AWS_ACCESS_KEY_ID?: string;

  @ValidateIf(env => isS3Required(env) && !env.AWS_SECRET_ACCESS_KEY)
  @IsNotEmpty({
    message:
      'S3_SECRET_ACCESS_KEY (or AWS_SECRET_ACCESS_KEY) is required when STORAGE_PROVIDER=s3 in staging/production',
  })
  S3_SECRET_ACCESS_KEY?: string;

  @IsOptional()
  @IsString()
  AWS_SECRET_ACCESS_KEY?: string;

  // --- SMS (Twilio creds required in prod-like envs when provider=twilio) ---
  @IsOptional()
  @IsEnum(SmsProviderName, { message: 'SMS_PROVIDER must be one of: twilio, null' })
  SMS_PROVIDER?: SmsProviderName;

  @ValidateIf(isTwilioRequired)
  @IsNotEmpty({
    message: 'TWILIO_ACCOUNT_SID is required when SMS_PROVIDER=twilio in staging/production',
  })
  TWILIO_ACCOUNT_SID?: string;

  @ValidateIf(isTwilioRequired)
  @IsNotEmpty({
    message: 'TWILIO_AUTH_TOKEN is required when SMS_PROVIDER=twilio in staging/production',
  })
  TWILIO_AUTH_TOKEN?: string;

  @ValidateIf(isTwilioRequired)
  @IsNotEmpty({
    message: 'TWILIO_FROM_NUMBER is required when SMS_PROVIDER=twilio in staging/production',
  })
  TWILIO_FROM_NUMBER?: string;

  // --- Email (provider-specific creds required in prod-like envs) -----------
  @IsOptional()
  @IsEnum(EmailProvider, { message: 'EMAIL_PROVIDER must be one of: smtp, ses, sendgrid' })
  EMAIL_PROVIDER?: EmailProvider;

  @ValidateIf(env => isProdLike(env) && emailProviderOf(env) === EmailProvider.Smtp)
  @IsNotEmpty({ message: 'SMTP_HOST is required when EMAIL_PROVIDER=smtp in staging/production' })
  SMTP_HOST?: string;

  @ValidateIf(env => isProdLike(env) && emailProviderOf(env) === EmailProvider.Smtp)
  @IsNotEmpty({ message: 'SMTP_USER is required when EMAIL_PROVIDER=smtp in staging/production' })
  SMTP_USER?: string;

  @ValidateIf(env => isProdLike(env) && emailProviderOf(env) === EmailProvider.Smtp)
  @IsNotEmpty({ message: 'SMTP_PASS is required when EMAIL_PROVIDER=smtp in staging/production' })
  SMTP_PASS?: string;

  @ValidateIf(env => isProdLike(env) && emailProviderOf(env) === EmailProvider.Sendgrid)
  @IsNotEmpty({
    message: 'SENDGRID_API_KEY is required when EMAIL_PROVIDER=sendgrid in staging/production',
  })
  SENDGRID_API_KEY?: string;

  /** Where the public contact form's messages are emailed. */
  @ValidateIf(env => !!env.CONTACT_INBOX_EMAIL?.trim())
  @IsEmail({}, { message: 'CONTACT_INBOX_EMAIL must be an email address' })
  CONTACT_INBOX_EMAIL?: string;

  // --- Scheduled jobs (Vercel Cron) -----------------------------------------
  /** Vercel Cron authenticates its calls to /api/cron/* with this secret. */
  @ValidateIf(env => !!process.env.VERCEL && isProdLike(env))
  @IsString()
  @MinLength(32, { message: 'CRON_SECRET must be set to at least 32 characters on Vercel' })
  CRON_SECRET?: string;

  // --- Logging --------------------------------------------------------------
  @IsOptional()
  @IsIn(['error', 'warn', 'info', 'http', 'verbose', 'debug', 'silly'], {
    message: 'LOG_LEVEL must be a valid winston level',
  })
  LOG_LEVEL?: string;

  // --- CORS (required in staging/production) -------------------------------
  // Only our own front-end may call the API from a browser: an explicit list
  // of https origins, never `*`, never http.
  @ValidateIf(isProdLike)
  @Matches(/^https:\/\/[^\s,*]+(\s*,\s*https:\/\/[^\s,*]+)*$/, {
    message:
      'CORS_ORIGIN must list the front-end https origin(s) in staging/production (comma-separated, no "*")',
  })
  CORS_ORIGIN?: string;

  // --- HTTPS ----------------------------------------------------------------
  @IsOptional()
  @IsIn(['true', 'false', ''], { message: "FORCE_HTTPS must be 'true' or 'false'" })
  FORCE_HTTPS?: string;

  // --- Audit ----------------------------------------------------------------
  // Master switch for audit-trail writes; unset means "production only".
  // Validated strictly: a typo (`1`, `yes`, `TRUE`) would otherwise read as
  // false and silently disable the trail in production.
  @IsOptional()
  @IsIn(['true', 'false', ''], {
    message: "AUDIT_ENABLED must be 'true' or 'false' (unset = enabled in production only)",
  })
  AUDIT_ENABLED?: string;
}

/**
 * Validates `process.env` against {@link EnvironmentVariables} and throws a
 * single aggregated error if anything is missing or malformed. Returns the
 * (coerced) validated object on success so `ConfigModule` can use it.
 */
export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
    // Keep undefined for unset vars so @ValidateIf/@IsOptional behave predictably.
    exposeDefaultValues: false,
  });

  const errors = validateSync(validated, {
    skipMissingProperties: false,
    whitelist: false,
    forbidUnknownValues: false,
  });

  if (errors.length > 0) {
    const details = errors
      .map(error => {
        const constraints = error.constraints ? Object.values(error.constraints) : ['is invalid'];
        return constraints.map(message => `  - ${message}`).join('\n');
      })
      .join('\n');

    throw new Error(
      `Invalid environment configuration — the application cannot start.\n` +
        `Fix the following ${errors.length} problem(s) in your .env / environment:\n` +
        `${details}\n`
    );
  }

  return validated;
}
