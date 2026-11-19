/**
 * HTTP security headers of the web app.
 *
 * The static ones are attached to every response by next.config.ts. The
 * Content-Security-Policy depends on runtime values (API origin, map tile
 * server), so it is built per request in src/proxy.ts.
 *
 * Kept free of `next-runtime-env` / React imports: next.config.ts loads it.
 */

const isProd = process.env.NODE_ENV === 'production';

export const STATIC_SECURITY_HEADERS: { key: string; value: string }[] = [
  // Never rendered inside someone else's frame (clickjacking).
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Geolocation stays available to this origin (courier app); the rest is off.
  {
    key: 'Permissions-Policy',
    value:
      'camera=(self), microphone=(), geolocation=(self), payment=(), usb=(), interest-cohort=()',
  },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
  // HTTPS only, for two years, subdomains included (production only: a dev
  // server on http://localhost must keep working).
  ...(isProd
    ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' }]
    : []),
];

/** `https://api.example.com/api/v1` → `https://api.example.com` (null when unparsable). */
function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/** Tile URL templates may carry `{s}` sub-domains: allow them with a wildcard. */
function tileSource(template: string | undefined): string | null {
  const t = template?.trim() || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const wildcard = t.includes('{s}.');
  const origin = originOf(t.replace(/\{[a-z]+\}/g, 'a'));
  if (!origin) return null;
  if (!wildcard) return origin;
  const u = new URL(origin);
  return `${u.protocol}//*.${u.host.split('.').slice(1).join('.')}`;
}

/**
 * Restrictive CSP: scripts only from this origin, API calls only to our API,
 * no plugins, no framing, forms only to ourselves.
 *
 * `script-src` keeps 'unsafe-inline' because Next.js and the runtime env
 * injection use inline bootstrap scripts; every other directive is strict.
 */
export function contentSecurityPolicy(): string {
  const api =
    originOf(process.env.NEXT_PUBLIC_API_URL) ?? (isProd ? null : 'http://localhost:3001');
  const tiles = tileSource(process.env.NEXT_PUBLIC_MAP_TILE_URL);
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': ["'self'", "'unsafe-inline'", ...(isProd ? [] : ["'unsafe-eval'"])],
    'style-src': ["'self'", "'unsafe-inline'"],
    // Delivery-proof photos may be served from object storage (presigned URLs on
    // another host): any HTTPS image is allowed, images cannot run code.
    'img-src': [
      "'self'",
      'data:',
      'blob:',
      'https:',
      ...(tiles ? [tiles] : []),
      ...(api ? [api] : []),
    ],
    'font-src': ["'self'", 'data:'],
    // Hot reload needs a websocket in development.
    'connect-src': ["'self'", ...(api ? [api] : []), ...(isProd ? [] : ['ws:', 'wss:'])],
    'media-src': ["'self'", 'blob:'],
    'worker-src': ["'self'", 'blob:'],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
    ...(isProd ? { 'upgrade-insecure-requests': [] } : {}),
  };
  return Object.entries(directives)
    .map(([k, v]) => (v.length ? `${k} ${v.join(' ')}` : k))
    .join('; ');
}
