/**
 * Areas behind a sign-in, or one-off pages reached from an e-mail: never
 * indexed (robots.txt + X-Robots-Tag). Kept free of imports: next.config.ts
 * loads it.
 */
export const PRIVATE_PATHS = [
  '/dashboard',
  '/courier',
  '/platform',
  '/compte',
  '/account',
  '/change-password',
  '/forgot-password',
  '/reset-password',
  '/verify-account',
] as const;
