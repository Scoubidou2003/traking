/**
 * Minimal IP allowlist matcher supporting exact addresses and IPv4 CIDR ranges.
 *
 * Express may report IPv4 clients as IPv4-mapped IPv6 (`::ffff:127.0.0.1`);
 * we normalize that form before comparing. IPv6 CIDR is not supported — list
 * IPv6 addresses exactly.
 */

function normalize(ip: string): string {
  const trimmed = ip.trim();
  const mapped = trimmed.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  return mapped ? mapped[1] : trimmed;
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let acc = 0;
  for (const part of parts) {
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    acc = (acc << 8) | n;
  }
  return acc >>> 0;
}

function matchesCidr(ip: string, cidr: string): boolean {
  const [range, bitsStr] = cidr.split('/');
  const bits = Number(bitsStr);
  if (!Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  const ipInt = ipv4ToInt(ip);
  const rangeInt = ipv4ToInt(range);
  if (ipInt === null || rangeInt === null) return false;
  if (bits === 0) return true;
  const mask = (0xffffffff << (32 - bits)) >>> 0;
  return (ipInt & mask) === (rangeInt & mask);
}

/** True if `ip` matches any entry (exact address or IPv4 CIDR) in `allowlist`. */
export function ipAllowed(ip: string | undefined, allowlist: string[]): boolean {
  if (!ip) return false;
  const client = normalize(ip);
  return allowlist.some((entry) => {
    const normEntry = normalize(entry);
    if (normEntry.includes('/')) return matchesCidr(client, normEntry);
    return client === normEntry;
  });
}
