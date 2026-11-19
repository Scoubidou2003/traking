import { ipAllowed } from '@/server/common/authz/ip-allowlist.util';

describe('ip-allowlist.util', () => {
  it('matches an exact IPv4 address', () => {
    expect(ipAllowed('203.0.113.7', ['203.0.113.7'])).toBe(true);
    expect(ipAllowed('203.0.113.8', ['203.0.113.7'])).toBe(false);
  });

  it('normalizes IPv4-mapped IPv6 addresses', () => {
    expect(ipAllowed('::ffff:127.0.0.1', ['127.0.0.1'])).toBe(true);
  });

  it('matches an IPv4 CIDR range', () => {
    expect(ipAllowed('10.1.2.3', ['10.1.0.0/16'])).toBe(true);
    expect(ipAllowed('10.2.2.3', ['10.1.0.0/16'])).toBe(false);
    expect(ipAllowed('192.168.1.42', ['192.168.1.0/24'])).toBe(true);
    expect(ipAllowed('192.168.2.42', ['192.168.1.0/24'])).toBe(false);
  });

  it('treats /0 as match-all', () => {
    expect(ipAllowed('8.8.8.8', ['0.0.0.0/0'])).toBe(true);
  });

  it('returns false for an undefined IP or empty list', () => {
    expect(ipAllowed(undefined, ['10.0.0.0/8'])).toBe(false);
    expect(ipAllowed('10.0.0.1', [])).toBe(false);
  });

  it('matches when any entry in a mixed list matches', () => {
    const list = ['203.0.113.7', '10.0.0.0/8'];
    expect(ipAllowed('10.9.9.9', list)).toBe(true);
    expect(ipAllowed('203.0.113.7', list)).toBe(true);
    expect(ipAllowed('8.8.8.8', list)).toBe(false);
  });
});
