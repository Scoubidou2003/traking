import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { STATIC_SECURITY_HEADERS } from './src/lib/security-headers';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Do not advertise the framework.
  poweredByHeader: false,
  // Local development data (uploads, logs) never ships with the functions.
  outputFileTracingExcludes: { '*': ['var/**', 'logs/**', 'test/**'] },
  // Security headers on every page; the CSP is added per request by src/proxy.ts.
  // API responses carry their own set (Helmet's, as the NestJS API did): see
  // src/server/http/route.ts.
  async headers() {
    return [{ source: '/((?!api/).*)', headers: STATIC_SECURITY_HEADERS }];
  },
};

export default withNextIntl(nextConfig);
