import { serialize, type CookieSerializeOptions } from 'cookie';

/**
 * Express's res.cookie / res.clearCookie, on the response headers of a route
 * handler: same library (cookie 0.7), same encoding, same attributes.
 */
export function setCookie(
  headers: Headers,
  name: string,
  value: string,
  options: CookieSerializeOptions = {}
): void {
  const opts: CookieSerializeOptions = { ...options };
  if (opts.maxAge != null) {
    const maxAge = Number(opts.maxAge);
    if (!Number.isNaN(maxAge)) {
      opts.expires = new Date(Date.now() + maxAge);
      opts.maxAge = Math.floor(maxAge / 1000);
    }
  }
  if (opts.path == null) opts.path = '/';
  headers.append('Set-Cookie', serialize(name, String(value), opts));
}

export function clearCookie(
  headers: Headers,
  name: string,
  options: CookieSerializeOptions = {}
): void {
  // Force expiration in the past; maxAge is never passed (Express 5).
  const opts: CookieSerializeOptions = { path: '/', ...options, expires: new Date(1) };
  delete opts.maxAge;
  setCookie(headers, name, '', opts);
}
