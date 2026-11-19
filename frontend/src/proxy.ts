import createMiddleware from 'next-intl/middleware';
import type { NextRequest } from 'next/server';
import { contentSecurityPolicy } from './lib/security-headers';

export const LOCALES = ['fr', 'en'] as const;
const LOCALE_COOKIE = 'NEXT_LOCALE';

/**
 * French is the default. URLs carry no locale prefix; the language chosen with
 * the switcher is remembered in the NEXT_LOCALE cookie (read here, per request).
 */
export default function proxy(request: NextRequest) {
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
  // API, API docs (/docs, /docs-json) and static files are not pages.
  matcher: ['/((?!api|docs|docs-json|_next/static|_next/image|favicon.ico|.*\\..*).*)'],
};
