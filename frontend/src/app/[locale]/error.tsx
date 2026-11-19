'use client';

import { useEffect } from 'react';
import { useParams } from 'next/navigation';
import { classifyError } from '@/lib/errors/errorClassifier';
import { ErrorLogger } from '@/lib/errors/errorLogger';
import { ErrorFallback } from '@/components/errors/ErrorFallback';

/**
 * Next.js route-level error handler for the [locale] segment.
 * Catches errors thrown by Server Components and page-level Client Components.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const params = useParams();
  const locale = (params?.locale as string) || 'en';

  const classified = classifyError(error);

  useEffect(() => {
    ErrorLogger.log(
      { ...classified, digest: error.digest },
      { locale, route: window.location.pathname, segment: 'locale' }
    );
  }, [error, locale]); // eslint-disable-line react-hooks/exhaustive-deps

  return <ErrorFallback error={{ ...classified, digest: error.digest }} reset={reset} />;
}
