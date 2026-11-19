import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { NotFoundFallback } from '@/components/errors/NotFoundFallback';

/**
 * Locale-level 404 handler.
 * not-found.tsx doesn't receive params, so we provide NextIntlClientProvider manually.
 */
export default async function NotFound() {
  const messages = await getMessages({ locale: 'en' });

  return (
    <NextIntlClientProvider messages={messages} locale="en">
      <NotFoundFallback />
    </NextIntlClientProvider>
  );
}
