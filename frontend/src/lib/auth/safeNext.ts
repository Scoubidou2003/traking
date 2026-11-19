/**
 * Post-login destination: only a path of this app is honoured (no open redirect).
 *
 * `startsWith('/')` alone is not enough: browsers read `/\evil.com` and
 * `/%09/evil.com` as `//evil.com`. The value is resolved against a fixed origin
 * and accepted only if it stays on it and contains no backslash or control
 * character.
 */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return null;
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(next);
  } catch {
    return null;
  }
  if (decoded.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(decoded)) return null;
  const base = 'https://app.invalid';
  try {
    const url = new URL(next, base);
    if (url.origin !== base) return null;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}
