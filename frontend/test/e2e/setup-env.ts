import { config } from 'dotenv';
import { resolve } from 'path';

/**
 * Environment of the e2e suite: the app's env files (.env.local wins, as in
 * Next.js), then the dedicated test database — never DATABASE_URL: the suite
 * truncates tables between tests.
 */
const root = resolve(__dirname, '../..');
config({ path: [resolve(root, '.env.local'), resolve(root, '.env')], quiet: true });

const url = process.env.DATABASE_URL_TEST?.trim();
if (!url) {
  throw new Error(
    'DATABASE_URL_TEST is not set — the test suite has no database to run against.\n' +
      'Add it to .env.local (see .env.example). It must point at a throw-away database.'
  );
}
process.env.DATABASE_URL = url;
(process.env as Record<string, string>).NODE_ENV = 'test';
process.env.APP_ENV = 'test';
