/**
 * Applies the migrations to the e2e test database (DATABASE_URL_TEST from
 * .env.local / .env). Never touches DATABASE_URL.
 */
import { execFileSync } from 'child_process';
import dotenv from 'dotenv';

dotenv.config({ path: ['.env.local', '.env'], quiet: true });
const url = process.env.DATABASE_URL_TEST;
if (!url) {
  console.error('DATABASE_URL_TEST is not set (see .env.example).');
  process.exit(1);
}
console.log(`Using test database: ${url.replace(/:[^:@]*@/, ':****@')}`);
execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: url },
});
