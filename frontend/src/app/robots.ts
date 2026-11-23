import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/seo';
import { PRIVATE_PATHS } from '@/lib/seo/private-paths';

// Read at request time: FRONTEND_URL is a deployment setting, not a build one.
export const dynamic = 'force-dynamic';

/** /robots.txt: public pages are open; signed-in areas, the API and tracking results are not. */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [...PRIVATE_PATHS, '/api/', '/docs', '/track/'],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
