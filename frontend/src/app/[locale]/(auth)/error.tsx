'use client';

import { useEffect } from 'react';
import { useParams } from 'next/navigation';
import { classifyError } from '@/lib/errors/errorClassifier';
import { ErrorLogger } from '@/lib/errors/errorLogger';
import { ErrorCategory } from '@/lib/errors/errorTypes';
import { ErrorFallback } from '@/components/errors/ErrorFallback';
import { toastService } from '@/lib/toast/toastService';

/**
 * Auth segment error handler.
 * Shows a toast for authentication-specific errors.
 */
export default function AuthError({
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
    ErrorLogger.log(classified, { locale, route: window.location.pathname, segment: 'auth' });

    if (classified.category === ErrorCategory.AUTH) {
      toastService.error('Authentication error. Please sign in again.');
    }
  }, [error, locale]); // eslint-disable-line react-hooks/exhaustive-deps

  return <ErrorFallback error={{ ...classified, digest: error.digest }} reset={reset} />;
}
