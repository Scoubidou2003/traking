import { generateTemporaryPassword } from '@/server/common/utils/password-generator.util';

describe('generateTemporaryPassword', () => {
  it('produces a 12-character password', () => {
    expect(generateTemporaryPassword()).toHaveLength(12);
  });

  it('satisfies the strong-password policy (lower/upper/digit/symbol)', () => {
    for (let i = 0; i < 50; i++) {
      const pw = generateTemporaryPassword();
      expect(/[a-z]/.test(pw)).toBe(true);
      expect(/[A-Z]/.test(pw)).toBe(true);
      expect(/[0-9]/.test(pw)).toBe(true);
      expect(/[^A-Za-z0-9]/.test(pw)).toBe(true);
    }
  });

  it('omits ambiguous characters (l, o, I, O, 0, 1)', () => {
    for (let i = 0; i < 50; i++) {
      expect(/[loIO01]/.test(generateTemporaryPassword())).toBe(false);
    }
  });

  it('is non-deterministic across calls', () => {
    const a = generateTemporaryPassword();
    const b = generateTemporaryPassword();
    expect(a).not.toBe(b);
  });
});
