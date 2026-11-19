import { randomInt } from 'crypto';

/**
 * Default (base) emails for the two seeded operator accounts.
 *
 * No password lives in the source: the seed takes `INITIAL_*_PASSWORD` from the
 * environment, or generates a random one it prints once (see
 * {@link generateInitialPassword}). Every seeded account lands with
 * `mustChangePassword=true`.
 *
 * On first login the operator is expected to change the password AND — while
 * the account still carries one of these *base* emails — may personalise the
 * email via `POST /auth/change-initial-password` (see `isBaseAdminEmail`).
 *
 * Override any of these at seed time with the `INITIAL_SUPER_ADMIN_*` /
 * `INITIAL_SYSTEM_ADMIN_*` env vars.
 */
export const DEFAULT_SUPER_ADMIN_EMAIL = 'admin.kaeyros2024@yopmail.com';
export const DEFAULT_SYSTEM_ADMIN_EMAIL = 'sysadmin.kaeyros2024@yopmail.com';

/**
 * A random one-time password meeting the IsStrongPassword policy
 * (>=10 chars, upper/lower/digit/symbol). Used by the seeds when no password is
 * provided through the environment — never a well-known shared value.
 */
export function generateInitialPassword(): string {
  const pick = (set: string) => set[randomInt(set.length)];
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const symbols = '!@#%^*-_+=';
  const all = lower + upper + digits + symbols;
  const chars = [pick(lower), pick(upper), pick(digits), pick(symbols)];
  while (chars.length < 20) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

/** The base emails a seeded operator ships with, until personalised. */
export const DEFAULT_ADMIN_EMAILS: readonly string[] = [
  DEFAULT_SUPER_ADMIN_EMAIL,
  DEFAULT_SYSTEM_ADMIN_EMAIL,
];

/**
 * True when `email` is still one of the seed's base placeholders (compared
 * case-insensitively). Only such accounts may change their email through the
 * first-login flow — once personalised, the option is gone.
 */
export function isBaseAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return DEFAULT_ADMIN_EMAILS.some((base) => base.toLowerCase() === normalized);
}
