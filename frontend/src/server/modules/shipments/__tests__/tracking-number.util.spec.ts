import {
  extractTrackingNumber,
  generateTrackingNumber,
  isWellFormedTrackingNumber,
  normalizeTrackingNumber,
} from '@/server/modules/shipments/tracking-number.util';

describe('tracking numbers', () => {
  it('generates well-formed, prefixed, year-stamped numbers', () => {
    const n = generateTrackingNumber('HXT', new Date('2026-05-01T00:00:00Z'));
    expect(n).toMatch(/^HXT-26-[0-9A-HJKMNP-TV-Z]{8}-[0-9A-HJKMNP-TV-Z]$/);
    expect(isWellFormedTrackingNumber(n)).toBe(true);
  });

  it('does not repeat across many draws', () => {
    const seen = new Set(Array.from({ length: 5000 }, () => generateTrackingNumber('HXT')));
    expect(seen.size).toBe(5000);
  });

  it('detects a single-character typo through the check character', () => {
    const n = generateTrackingNumber('HXT');
    const chars = n.split('');
    const i = 8; // inside the random part
    chars[i] = chars[i] === 'A' ? 'B' : 'A';
    expect(isWellFormedTrackingNumber(chars.join(''))).toBe(false);
  });

  it('normalizes case and spaces', () => {
    const n = generateTrackingNumber('HXT');
    expect(normalizeTrackingNumber(` ${n.toLowerCase().replace(/-/g, '- ')} `)).toBe(n);
  });

  it('extracts the number from a QR payload URL and rejects anything else', () => {
    const n = generateTrackingNumber('HXT');
    expect(extractTrackingNumber(`https://app.example/track/${n}`)).toBe(n);
    expect(extractTrackingNumber(n.toLowerCase())).toBe(n);
    expect(extractTrackingNumber('https://evil.example/?q=1')).toBeNull();
    expect(extractTrackingNumber('DROP TABLE')).toBeNull();
  });
});
