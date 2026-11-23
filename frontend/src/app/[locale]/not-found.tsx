import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { PublicNotFound } from '@/components/errors/PublicNotFound';

/** Its own title, never indexed, no canonical address. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: await getLocale(), namespace: 'app.notFound' });
  return {
    title: t('title'),
    robots: { index: false, follow: true },
    alternates: { canonical: null },
  };
}

export default function NotFound() {
  return <PublicNotFound />;
}
