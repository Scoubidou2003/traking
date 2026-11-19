import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'crypto';

/**
 * Symmetric encryption for TOTP secrets at rest (AES-256-GCM).
 *
 * The MFA secret is a bearer credential: anyone holding it can generate valid
 * codes forever. Storing it in plaintext would make a single DB read a full 2FA
 * bypass, so we encrypt with an application-held key (`MFA_ENCRYPTION_KEY`) that
 * never touches the database. Defence-in-depth, not a substitute for DB access
 * control.
 *
 * Wire format (all base64url, dot-separated): `iv.authTag.ciphertext`.
 */

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12; // GCM standard nonce length
const KEY_BYTES = 32; // AES-256

/**
 * Derive a stable 32-byte key from the configured secret. Accepts any
 * non-trivial passphrase (hashed to fixed length) so operators aren't forced to
 * hand-generate exactly 32 bytes, while still allowing a raw 32-byte hex/base64
 * key to be used directly if they prefer.
 */
function deriveKey(rawKey: string): Buffer {
  return createHash('sha256').update(rawKey, 'utf8').digest().subarray(0, KEY_BYTES);
}

export function encryptMfaSecret(plaintext: string, rawKey: string): string {
  const key = deriveKey(rawKey);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [
    iv.toString('base64url'),
    authTag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.');
}

export function decryptMfaSecret(payload: string, rawKey: string): string {
  const parts = payload.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed MFA secret ciphertext');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const key = deriveKey(rawKey);
  const iv = Buffer.from(ivB64, 'base64url');
  const authTag = Buffer.from(tagB64, 'base64url');
  const ciphertext = Buffer.from(dataB64, 'base64url');
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString('utf8');
}

/** Constant-time string comparison for recovery-code / token checks. */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}
