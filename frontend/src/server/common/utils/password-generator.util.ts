import * as crypto from 'crypto';

/**
 * Generate a 12-character temporary password with at least three lowercase,
 * two uppercase, two digits and one symbol, then shuffled. Ambiguous
 * characters (l/o/I/O/0/1) are omitted. Uses crypto.randomInt for unbiased
 * selection. Used for admin invites where the user must rotate on first login.
 */
export function generateTemporaryPassword(): string {
  const lowers = 'abcdefghijkmnpqrstuvwxyz'; // omit l, o to reduce ambiguity
  const uppers = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // omit I, O
  const digits = '23456789'; // omit 0, 1
  const symbols = '!@#$%^&*';
  const pool = lowers + uppers + digits + symbols;
  const picks = [
    pick(lowers),
    pick(lowers),
    pick(lowers),
    pick(uppers),
    pick(uppers),
    pick(digits),
    pick(digits),
    pick(symbols),
    pick(pool),
    pick(pool),
    pick(pool),
    pick(pool),
  ];
  return shuffle(picks).join('');
}

function pick(s: string): string {
  return s[crypto.randomInt(s.length)];
}

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
