import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { contentSecurityPolicy } from './lib/security-headers';

export const LOCALES = ['fr', 'en'] as const;
const LOCALE_COOKIE = 'NEXT_LOCALE';

/**
 * CORS of the API, as the NestJS backend set it (`enableCors` with the `cors`
 * library): the origins of CORS_ORIGIN, credentials allowed, Retry-After
 * exposed. The web app itself is on the same origin and does not need it.
 */
function allowedOrigins(): string[] {
  return process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map(origin => origin.trim())
    : ['http://localhost:3000', 'http://localhost:3001'];
}

function apiCors(request: NextRequest): NextResponse {
  const origin = request.headers.get('origin');
  const allowed = origin !== null && allowedOrigins().includes(origin);
  const headers = new Headers({ Vary: 'Origin' });
  if (allowed) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Credentials', 'true');
    headers.set('Access-Control-Expose-Headers', 'Retry-After');
  }
  if (request.method === 'OPTIONS' && request.headers.has('access-control-request-method')) {
    // Preflight (cors defaults): every method, the requested headers, 204.
    if (allowed) {
      headers.set('Access-Control-Allow-Methods', 'GET,HEAD,PUT,PATCH,POST,DELETE');
      const requested = request.headers.get('access-control-request-headers');
      if (requested) {
        headers.set('Access-Control-Allow-Headers', requested);
        headers.append('Vary', 'Access-Control-Request-Headers');
      }
    }
    headers.set('Content-Length', '0');
    return new NextResponse(null, { status: 204, headers });
  }
  const response = NextResponse.next();
  headers.forEach((value, key) => response.headers.set(key, value));
  return response;
}

/**
 * In production, a request that reached us over plain HTTP is sent to the
 * HTTPS address (308 keeps the method and body). Vercel already does this at
 * its edge; this covers any other host behind a proxy. HSTS then keeps the
 * browser on HTTPS (src/lib/security-headers.ts).
 */
function httpsRedirect(request: NextRequest): NextResponse | null {
  if (process.env.NODE_ENV !== 'production') return null;
  if (request.headers.get('x-forwarded-proto') !== 'http') return null;
  const host = request.headers.get('host') ?? '';
  if (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return null;
  const url = request.nextUrl.clone();
  url.protocol = 'https:';
  url.host = host;
  url.port = '';
  return NextResponse.redirect(url, 308);
}

/**
 * Pages: French is the default. URLs carry no locale prefix; the language
 * chosen with the switcher is remembered in the NEXT_LOCALE cookie (read here,
 * per request).
 */
export default function proxy(request: NextRequest) {
  const insecure = httpsRedirect(request);
  if (insecure) return insecure;
  if (request.nextUrl.pathname.startsWith('/api/')) return apiCors(request);

  const chosen = request.cookies.get(LOCALE_COOKIE)?.value;
  const response = createMiddleware({
    locales: LOCALES,
    defaultLocale: chosen === 'en' ? 'en' : 'fr',
    localePrefix: 'never',
    localeDetection: false,
    // The switcher owns this cookie; the middleware must never overwrite it.
    localeCookie: false,
  })(request);
  response.headers.set('Content-Security-Policy', contentSecurityPolicy());
  return response;
}

export const config = {
  // Pages and the API (for CORS). API docs (/docs, /docs-json), Vercel Cron
  // calls (/api/cron) and static files are left alone.
  matcher: [
    '/api/v1/:path*',
    '/((?!api|docs|docs-json|_next/static|_next/image|favicon.ico|.*\\..*).*)',
  ],
};
