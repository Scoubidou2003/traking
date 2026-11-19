import { AccountLockedException } from '../../../common/exceptions/custom-exceptions';
import { t } from '../../../common/i18n/translate.util';

/**
 * Failed-login lockout helpers.
 *
 * The lock is checked BEFORE any credential is compared: a locked account gets
 * the same answer whatever password or code was sent, so guessing cannot
 * continue through the lock and a correct guess is never revealed by a
 * different reply.
 */

/** Hard ceiling on the doubling exponent so `2 ** n` can never overflow. */
const MAX_ESCALATION_STEPS = 16;

/** Throw `AccountLockedException` while `lockedUntil` is in the future. */
export function assertNotLocked(lockedUntil: Date | null, now: Date = new Date()): void {
  if (!lockedUntil || lockedUntil <= now) return;
  const retryAfterSeconds = Math.ceil((lockedUntil.getTime() - now.getTime()) / 1000);
  const minutes = Math.ceil(retryAfterSeconds / 60);
  throw new AccountLockedException(
    t('auth.login.accountLocked', `Account temporarily locked, try again in ${minutes} min`, {
      minutes,
    }),
    retryAfterSeconds,
  );
}

/**
 * Duration of the next lock: `base` doubled once per previous consecutive
 * lockout, never above `max` (15 → 30 → 60 … with the defaults).
 */
export function lockoutDurationMinutes(
  previousLockouts: number,
  baseMinutes: number,
  maxMinutes: number,
): number {
  const steps = Math.min(Math.max(previousLockouts, 0), MAX_ESCALATION_STEPS);
  return Math.min(baseMinutes * 2 ** steps, Math.max(baseMinutes, maxMinutes));
}
