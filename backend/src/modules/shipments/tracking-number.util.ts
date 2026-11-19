import { randomInt } from 'crypto';

/**
 * Public tracking numbers: `<PREFIX>-<YY>-<8 random Crockford base32>-<check>`,
 * e.g. `HXT-26-7KQ4M9TZ-R`.
 *
 * - Random, not sequential: no global counter to contend on, and a valid number
 *   cannot be guessed from a neighbouring one (enumeration resistance, 40 bits
 *   of entropy per year prefix). Uniqueness is guaranteed by the DB constraint;
 *   the caller retries on the (astronomically rare) collision.
 * - Crockford alphabet: no I, L, O, U — nothing a courier misreads aloud.
 * - The trailing check character (weighted mod 32) rejects most single-character
 *   typos and transpositions before any DB hit, and stays URL-safe.
 */

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const RANDOM_LENGTH = 8;

function checkChar(body: string): string {
  let sum = 0;
  let weight = 1;
  for (const ch of body) {
    const v = ALPHABET.indexOf(ch);
    if (v >= 0) sum += v * weight;
    weight = weight === 7 ? 1 : weight + 2;
  }
  return ALPHABET[sum % 32];
}

export function generateTrackingNumber(prefix: string, now = new Date()): string {
  const yy = String(now.getUTCFullYear() % 100).padStart(2, '0');
  let random = '';
  for (let i = 0; i < RANDOM_LENGTH; i++) random += ALPHABET[randomInt(ALPHABET.length)];
  const body = `${yy}${random}`;
  return `${prefix}-${yy}-${random}-${checkChar(body)}`;
}

/** Uppercases, trims and strips spaces so "hxt 26 7kq4…" still matches. */
export function normalizeTrackingNumber(input: string): string {
  return input.trim().toUpperCase().replace(/\s+/g, '');
}

const SHAPE = /^[A-Z]{2,6}-\d{2}-[0-9A-Z]{8}-[0-9A-Z]$/;

/** Cheap structural + checksum validation, done before touching the DB. */
export function isWellFormedTrackingNumber(value: string): boolean {
  if (!SHAPE.test(value)) return false;
  const [, yy, random, check] = value.split('-');
  return checkChar(`${yy}${random}`) === check;
}

/**
 * QR payloads are either the bare tracking number or a public tracking URL
 * ending in it (`https://…/track/HXT-26-…`). Anything else is rejected.
 */
export function extractTrackingNumber(scanned: string): string | null {
  const raw = scanned.trim();
  const candidate = normalizeTrackingNumber(
    raw.includes('/') ? (raw.split('/').filter(Boolean).pop() ?? '') : raw,
  );
  return isWellFormedTrackingNumber(candidate) ? candidate : null;
}
