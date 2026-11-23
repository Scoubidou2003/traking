import type { MetadataRoute } from 'next';
import { PUBLIC_PAGES, siteUrl } from '@/lib/seo';

// Read at request time: FRONTEND_URL is a deployment setting, not a build one.
export const dynamic = 'force-dynamic';

/** The public pages, for search engines (/sitemap.xml). */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  const priority: Partial<Record<keyof typeof PUBLIC_PAGES, number>> = {
    home: 1,
    send: 0.9,
    track: 0.9,
    points: 0.8,
    business: 0.8,
    receive: 0.7,
    help: 0.7,
  };
  return Object.entries(PUBLIC_PAGES).map(([key, path]) => ({
    url: `${base}${path === '/' ? '' : path}`,
    changeFrequency: key === 'privacy' || key === 'terms' ? 'yearly' : 'weekly',
    priority: priority[key as keyof typeof PUBLIC_PAGES] ?? 0.4,
  }));
}
