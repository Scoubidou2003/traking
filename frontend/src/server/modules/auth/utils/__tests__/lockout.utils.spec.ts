import { assertNotLocked, lockoutDurationMinutes } from '@/server/modules/auth/utils/lockout.utils';
import { AccountLockedException } from '@/server/http/exceptions';

describe('lockout.utils', () => {
  describe('assertNotLocked', () => {
    const now = new Date('2026-01-01T12:00:00Z');

    it('passes when there is no lock or it has expired', () => {
      expect(() => assertNotLocked(null, now)).not.toThrow();
      expect(() => assertNotLocked(new Date(now.getTime() - 1), now)).not.toThrow();
      expect(() => assertNotLocked(now, now)).not.toThrow();
    });

    it('throws AccountLockedException with the seconds left while locked', () => {
      const lockedUntil = new Date(now.getTime() + 90_500);
      let caught: unknown;
      try {
        assertNotLocked(lockedUntil, now);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(AccountLockedException);
      const body = (caught as AccountLockedException).getResponse() as Record<string, unknown>;
      expect(body).toMatchObject({ errorCode: 'ACCOUNT_LOCKED', retryAfterSeconds: 91 });
      expect(body.message).toContain('2 min');
    });
  });

  describe('lockoutDurationMinutes', () => {
    it('doubles per previous lockout up to the cap', () => {
      expect([0, 1, 2, 3, 10].map((n) => lockoutDurationMinutes(n, 15, 60))).toEqual([
        15, 30, 60, 60, 60,
      ]);
    });

    it('never goes below the base when the cap is misconfigured lower', () => {
      expect(lockoutDurationMinutes(3, 15, 5)).toBe(15);
    });

    it('stays finite for huge or negative counts', () => {
      expect(lockoutDurationMinutes(10_000, 15, 1_440)).toBe(1_440);
      expect(lockoutDurationMinutes(-1, 15, 60)).toBe(15);
    });
  });
});
