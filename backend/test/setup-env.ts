import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { parse } from 'dotenv';

/**
 * Jest `setupFiles` hook — points the suite at the **test** database before any
 * spec (and therefore `AppModule` → `ConfigModule` → `validateEnv`) is imported.
 *
 * Why this exists: the npm scripts used to do `DATABASE_URL=$DATABASE_URL_TEST
 * jest`, but that expansion happens in the *shell*, which never reads `.env`.
 * With `DATABASE_URL_TEST` unexported the child process got `DATABASE_URL=''` —
 * and since `@nestjs/config` never overrides a key already present in
 * `process.env`, `.env` could not fill the gap and the boot failed with
 * "DATABASE_URL is required". Resolving the value here, from the same files the
 * app itself reads, makes `npm test` / `npm run test:e2e` work from a bare shell.
 *
 * `DATABASE_URL_TEST` is mandatory and never falls back to `DATABASE_URL`: the
 * e2e suite truncates tables between tests, so a silent fallback would wipe the
 * developer's development database.
 */

/** Env files in the same precedence order as `ConfigModule` (earlier wins). */
const ENV_FILES = ['.env.local', '.env'];

const PROJECT_ROOT = resolve(__dirname, '..');

/** Reads a key from the env files without leaking the rest into `process.env`. */
function fromEnvFiles(key: string): string | undefined {
  for (const file of ENV_FILES) {
    const path = resolve(PROJECT_ROOT, file);
    if (!existsSync(path)) continue;

    const value = parse(readFileSync(path))[key]?.trim();
    if (value) return value;
  }
  return undefined;
}

function resolveTestDatabaseUrl(): string {
  // An exported shell variable wins, so CI can override without touching .env.
  const url = process.env.DATABASE_URL_TEST?.trim() || fromEnvFiles('DATABASE_URL_TEST');

  if (!url) {
    throw new Error(
      'DATABASE_URL_TEST is not set — the test suite has no database to run against.\n' +
        `Add it to .env (see .env.example) or export it, then re-run.\n` +
        'It must point at a throw-away database: the suite truncates tables between tests.\n' +
        'Run `npm run test:setup` to create the local one.',
    );
  }

  return url;
}

const testDatabaseUrl = resolveTestDatabaseUrl();

// Tests always talk to the test database, whatever `.env` says for DATABASE_URL.
process.env.DATABASE_URL = testDatabaseUrl;
process.env.DATABASE_URL_TEST = testDatabaseUrl;
