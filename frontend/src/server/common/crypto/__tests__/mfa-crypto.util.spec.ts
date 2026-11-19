import { decryptMfaSecret, encryptMfaSecret, safeEqual } from '@/server/common/crypto/mfa-crypto.util';

describe('mfa-crypto.util', () => {
  const key = 'a-test-encryption-key-at-least-16';

  it('round-trips a secret', () => {
    const secret = 'JBSWY3DPEHPK3PXP';
    const enc = encryptMfaSecret(secret, key);
    expect(enc).not.toContain(secret);
    expect(decryptMfaSecret(enc, key)).toBe(secret);
  });

  it('produces a fresh IV each time (ciphertext differs)', () => {
    const a = encryptMfaSecret('same', key);
    const b = encryptMfaSecret('same', key);
    expect(a).not.toBe(b);
    expect(decryptMfaSecret(a, key)).toBe('same');
    expect(decryptMfaSecret(b, key)).toBe('same');
  });

  it('fails to decrypt with the wrong key', () => {
    const enc = encryptMfaSecret('secret', key);
    expect(() => decryptMfaSecret(enc, 'a-different-wrong-key-16chars!!')).toThrow();
  });

  it('rejects a tampered ciphertext (GCM auth tag)', () => {
    const enc = encryptMfaSecret('secret', key);
    const parts = enc.split('.');
    const tampered = [parts[0], parts[1], Buffer.from('evil').toString('base64url')].join('.');
    expect(() => decryptMfaSecret(tampered, key)).toThrow();
  });

  it('rejects a malformed payload', () => {
    expect(() => decryptMfaSecret('not-valid', key)).toThrow(/Malformed/);
  });

  it('safeEqual compares in constant time by value', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});
