import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { brand } from '@/config/brand';

/**
 * Public address of the site, for absolute links in metadata, the sitemap
 * and robots.txt. FRONTEND_URL is the one the server already uses in e-mails;
 * on Vercel the production domain is the fallback.
 */
export function siteUrl(): string {
  const raw =
    process.env.FRONTEND_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : 'http://localhost:3000');
  return raw.split(',')[0].trim().replace(/\/+$/, '');
}

/** Share image (1200×630) in public/. */
export const OG_IMAGE = { url: '/og-image.jpg', width: 1200, height: 630 };

/** Public pages indexed by search engines, with their key in the `app.seo` messages. */
export const PUBLIC_PAGES = {
  home: '/',
  send: '/envoyer',
  receive: '/recevoir',
  points: '/points-relais',
  business: '/professionnels',
  help: '/aide',
  track: '/track',
  privacy: '/privacy',
  terms: '/terms',
  login: '/login',
  register: '/register',
} as const;

export type SeoPage = keyof typeof PUBLIC_PAGES;

/**
 * Title, description, canonical address and share card of a public page,
 * in the visitor's language.
 */
export async function pageMetadata(
  page: SeoPage,
  params: Promise<{ locale: string }>,
  extra: Metadata = {}
): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'app.seo' });
  const title = t(`${page}.title`);
  const description = t(`${page}.description`);
  const path = PUBLIC_PAGES[page];
  return {
    // The home title already carries the brand: no "· HexaTrace" suffix.
    title: page === 'home' ? { absolute: title } : title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: 'website',
      siteName: brand.name,
      locale: locale === 'en' ? 'en_GB' : 'fr_FR',
      url: path,
      title,
      description,
      images: [{ ...OG_IMAGE, alt: t('ogAlt') }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [OG_IMAGE.url],
    },
    ...extra,
  };
}

/** `export const generateMetadata = seoFor('help')` in a page's layout. */
export function seoFor(page: SeoPage, extra?: Metadata) {
  return ({ params }: { params: Promise<{ locale: string }> }) => pageMetadata(page, params, extra);
}
