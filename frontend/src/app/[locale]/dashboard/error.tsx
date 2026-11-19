'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { classifyError } from '@/lib/errors/errorClassifier';
import { ErrorLogger } from '@/lib/errors/errorLogger';
import { ErrorCategory } from '@/lib/errors/errorTypes';
import { ErrorFallback } from '@/components/errors/ErrorFallback';

/**
 * Dashboard segment error handler.
 * Redirects to login on authentication errors.
 */
export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const params = useParams();
  const router = useRouter();
  const locale = (params?.locale as string) || 'en';

  const classified = classifyError(error);

  useEffect(() => {
    ErrorLogger.log(classified, { locale, route: window.location.pathname, segment: 'dashboard' });

    if (classified.category === ErrorCategory.AUTH) {
      router.push(`/${locale}/login`);
    }
  }, [error, locale, router]); // eslint-disable-line react-hooks/exhaustive-deps

  return <ErrorFallback error={{ ...classified, digest: error.digest }} reset={reset} />;
}
