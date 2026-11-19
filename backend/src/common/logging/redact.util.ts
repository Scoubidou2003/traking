/**
 * Log redaction — the single place that decides what must never reach a log
 * sink (console, file, DB, or the S3 archive).
 *
 * Matching is case-insensitive: sensitive keys are matched by **substring**
 * (so `newPassword`, `currentPassword`, `refreshToken`, `x-api-key` are all
 * caught) plus a small set of **exact** keys (`code`, `otp`, `pin`) that would
 * be too broad as substrings (they must not redact `statusCode` / `errorCode`).
 */
const SENSITIVE_SUBSTRINGS = [
  'password',
  'secret',
  'token',
  'authorization',
  'apikey',
  'creditcard',
  'cvv',
  'ssn',
];

const SENSITIVE_EXACT = ['code', 'otp', 'pin'];

export const REDACTED = '[REDACTED]';
/** Personal data (GDPR): never written to a log sink either. */
export const REDACTED_PII = '[PII]';

const PERSONAL_SUBSTRINGS = [
  'email',
  'phone',
  'firstname',
  'lastname',
  'fullname',
  'displayname',
  'addressline',
  'street',
  'postalcode',
  'zipcode',
  'latitude',
  'longitude',
  'birth',
  'iban',
];
const PERSONAL_EXACT = ['name', 'address', 'lat', 'lng', 'instructions', 'deliveryinstructions'];

/** Keys holding personal data (names, contact details, addresses, positions). */
export function isPersonalKey(key: string): boolean {
  const k = key.toLowerCase().replace(/[-_]/g, '');
  return PERSONAL_EXACT.includes(k) || PERSONAL_SUBSTRINGS.some((p) => k.includes(p));
}

export function isSensitiveKey(key: string): boolean {
  const k = key.toLowerCase();
  if (SENSITIVE_EXACT.includes(k)) return true;
  // Strip separators so `x-api-key` / `credit_card` match `apikey` / `creditcard`.
  const normalized = k.replace(/[-_]/g, '');
  return SENSITIVE_SUBSTRINGS.some((p) => normalized.includes(p));
}

/**
 * Deep-clone `value`, replacing the value of any sensitive key with `[REDACTED]`
 * and of any personal-data key with `[PII]`.
 * Non-objects pass through untouched. Bounded depth guards against cycles /
 * pathological nesting.
 */
export function redact<T>(value: T, depth = 0): T {
  if (depth > 6 || value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((v) => redact(v, depth + 1)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = isSensitiveKey(k)
        ? REDACTED
        : isPersonalKey(k)
          ? REDACTED_PII
          : redact(v, depth + 1);
    }
    return out as unknown as T;
  }
  return value;
}

/** Drop the query string from a URL before logging it (`?token=`, `?code=`, …). */
export function sanitizeUrl(url: string): string {
  if (!url) return url;
  const i = url.indexOf('?');
  return i === -1 ? url : url.slice(0, i);
}

/** `jane.doe@example.com` → `j***@example.com`, for the rare message that must hint at an address. */
export function maskEmail(email: string | null | undefined): string {
  if (!email) return '';
  const at = email.indexOf('@');
  return at <= 0 ? '***' : `${email[0]}***${email.slice(at)}`;
}

/** `+33612345678` → `***78`. */
export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return '';
  return `***${phone.replace(/\D/g, '').slice(-2)}`;
}
