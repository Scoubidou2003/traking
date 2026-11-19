import {
  isPersonalKey,
  isSensitiveKey,
  maskEmail,
  maskPhone,
  redact,
  sanitizeUrl,
  REDACTED,
  REDACTED_PII,
} from '@/server/logging/redact';

describe('redact.util', () => {
  describe('isSensitiveKey', () => {
    it.each([
      'password',
      'newPassword',
      'currentPassword',
      'refreshToken',
      'accessToken',
      'x-api-key',
      'apiKey',
      'authorization',
      'code',
      'otp',
      'OTP',
    ])('flags %s', (key) => {
      expect(isSensitiveKey(key)).toBe(true);
    });

    it.each(['statusCode', 'errorCode', 'zipcode', 'email', 'id', 'count'])(
      'does not flag %s',
      (key) => {
        expect(isSensitiveKey(key)).toBe(false);
      },
    );
  });

  describe('isPersonalKey', () => {
    it.each([
      'email',
      'actorEmail',
      'phone',
      'firstName',
      'last_name',
      'addressLine1',
      'latitude',
      'name',
    ])('flags %s as personal data', (key) => {
      expect(isPersonalKey(key)).toBe(true);
    });

    it.each(['statusCode', 'id', 'count', 'tenantId', 'status', 'ipAddress', 'trackingNumber'])(
      'does not flag %s',
      (key) => {
        expect(isPersonalKey(key)).toBe(false);
      },
    );

    it('masks emails and phones for messages', () => {
      expect(maskEmail('jane.doe@example.com')).toBe('j***@example.com');
      expect(maskPhone('+33 6 12 34 56 78')).toBe('***78');
    });
  });

  describe('redact', () => {
    it('replaces personal data with [PII]', () => {
      expect(
        redact({
          recipient: { name: 'Jane', phone: '+33612345678', addressLine1: '1 rue X' },
          ok: 1,
        }),
      ).toEqual({
        recipient: { name: REDACTED_PII, phone: REDACTED_PII, addressLine1: REDACTED_PII },
        ok: 1,
      });
    });

    it('redacts sensitive keys at any depth', () => {
      const input = {
        email: 'a@b.com',
        password: 'hunter2',
        nested: { newPassword: 'x', otp: '123456', keep: 'ok' },
        list: [{ token: 'abc' }, { safe: 1 }],
      };
      expect(redact(input)).toEqual({
        email: REDACTED_PII,
        password: REDACTED,
        nested: { newPassword: REDACTED, otp: REDACTED, keep: 'ok' },
        list: [{ token: REDACTED }, { safe: 1 }],
      });
    });

    it('leaves statusCode/errorCode intact', () => {
      expect(redact({ statusCode: 500, errorCode: 'X' })).toEqual({
        statusCode: 500,
        errorCode: 'X',
      });
    });

    it('passes primitives through', () => {
      expect(redact('plain')).toBe('plain');
      expect(redact(42)).toBe(42);
      expect(redact(null)).toBeNull();
    });
  });

  describe('sanitizeUrl', () => {
    it('strips the query string', () => {
      expect(sanitizeUrl('/api/auth/reset?token=secret&code=123')).toBe('/api/auth/reset');
    });
    it('returns the path unchanged when there is no query', () => {
      expect(sanitizeUrl('/api/users')).toBe('/api/users');
    });
  });
});
