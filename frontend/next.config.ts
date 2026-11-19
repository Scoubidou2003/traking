import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { STATIC_SECURITY_HEADERS } from './src/lib/security-headers';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/**
 * NestJS → Next.js migration: API routes not yet ported to route handlers
 * (src/app/api/v1) are forwarded to the NestJS backend, so the app stays
 * complete at every step. `fallback` rewrites only apply when no route
 * handler matches. LEGACY_API_URL (server-side, e.g. http://localhost:3001) is
 * set only during the transition and goes away with backend/.
 */
const legacyApiUrl = process.env.LEGACY_API_URL?.replace(/\/$/, '');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Do not advertise the framework.
  poweredByHeader: false,
  // Security headers on every page; the CSP is added per request by src/proxy.ts.
  // API responses carry their own set (Helmet's, as the NestJS API did): see
  // src/server/http/route.ts.
  async headers() {
    return [{ source: '/((?!api/).*)', headers: STATIC_SECURITY_HEADERS }];
  },
  async rewrites() {
    return {
      beforeFiles: [],
      afterFiles: [],
      fallback: legacyApiUrl
        ? [
            { source: '/api/:path*', destination: `${legacyApiUrl}/api/:path*` },
            { source: '/docs', destination: `${legacyApiUrl}/docs` },
            { source: '/docs/:path*', destination: `${legacyApiUrl}/docs/:path*` },
          ]
        : [],
    };
  },
};

export default withNextIntl(nextConfig);
