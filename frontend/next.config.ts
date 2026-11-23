import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { STATIC_SECURITY_HEADERS } from './src/lib/security-headers';
import { PRIVATE_PATHS } from './src/lib/seo/private-paths';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Do not advertise the framework.
  poweredByHeader: false,
  // next/image serves resized AVIF/WebP copies instead of the original files.
  images: { formats: ['image/avif', 'image/webp'] },
  // Local development data (uploads, logs) never ships with the functions.
  outputFileTracingExcludes: { '*': ['var/**', 'logs/**', 'test/**'] },
  // Security headers on every page; the CSP is added per request by src/proxy.ts.
  // API responses carry their own set (Helmet's, as the NestJS API did): see
  // src/server/http/route.ts.
  async headers() {
    const noIndex = [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }];
    return [
      { source: '/((?!api/).*)', headers: STATIC_SECURITY_HEADERS },
      // Signed-in areas and tracking results are never indexed.
      ...PRIVATE_PATHS.flatMap(p => [
        { source: p, headers: noIndex },
        { source: `${p}/:path*`, headers: noIndex },
      ]),
      { source: '/track/:number', headers: noIndex },
      { source: '/api/:path*', headers: noIndex },
    ];
  },
};

export default withNextIntl(nextConfig);
