'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, AlertTriangle, Home, RefreshCw, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { isDevelopment } from '@/lib/env';
import { AppError, ErrorCategory, ErrorSeverity } from '@/lib/errors/errorTypes';

interface ErrorFallbackProps {
  error: AppError;
  reset?: () => void;
  showHomeButton?: boolean;
}

const CATEGORY_MESSAGES: Record<ErrorCategory, { title: string; description: string }> = {
  [ErrorCategory.NETWORK]: {
    title: 'Connection Problem',
    description: 'Check your internet connection and try again.',
  },
  [ErrorCategory.AUTH]: {
    title: 'Authentication Error',
    description: 'You are not authorized to view this content.',
  },
  [ErrorCategory.VALIDATION]: {
    title: 'Invalid Data',
    description: 'The submitted data is invalid. Please check your inputs.',
  },
  [ErrorCategory.NOT_FOUND]: {
    title: 'Not Found',
    description: 'The requested resource could not be found.',
  },
  [ErrorCategory.SERVER]: {
    title: 'Server Error',
    description: 'Something went wrong on our end. Please try again later.',
  },
  [ErrorCategory.RUNTIME]: {
    title: 'Application Error',
    description: 'An unexpected error occurred in the application.',
  },
  [ErrorCategory.UNKNOWN]: {
    title: 'Something Went Wrong',
    description: 'An unexpected error occurred. Please try again.',
  },
};

function ErrorIcon({ severity }: { severity: ErrorSeverity }) {
  if (severity === ErrorSeverity.FATAL || severity === ErrorSeverity.HIGH) {
    return <XCircle className="h-12 w-12 text-destructive" />;
  }
  if (severity === ErrorSeverity.MEDIUM) {
    return <AlertTriangle className="h-12 w-12 text-orange-500" />;
  }
  return <AlertCircle className="h-12 w-12 text-yellow-500" />;
}

export function ErrorFallback({ error, reset, showHomeButton = true }: ErrorFallbackProps) {
  const router = useRouter();
  const [showDetails, setShowDetails] = useState(false);

  const { title, description } =
    CATEGORY_MESSAGES[error.category] ?? CATEGORY_MESSAGES[ErrorCategory.UNKNOWN];
  const canRetry = reset && error.severity !== ErrorSeverity.FATAL;

  return (
    <div className="flex min-h-100 items-center justify-center p-4">
      <Card className="w-full max-w-lg">
        <CardHeader className="text-center">
          <div className="mx-auto mb-4">
            <ErrorIcon severity={error.severity} />
          </div>
          <CardTitle className="text-2xl">{title}</CardTitle>
          <CardDescription className="text-base">{description}</CardDescription>
        </CardHeader>

        <CardContent>
          {error.message && (
            <div className="rounded-md bg-muted p-4">
              <p className="text-sm text-muted-foreground">{error.message}</p>
            </div>
          )}

          {isDevelopment && (
            <div className="mt-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowDetails(v => !v)}
                className="w-full"
              >
                {showDetails ? 'Hide details' : 'Show details'}
              </Button>

              {showDetails && (
                <div className="mt-2 space-y-1 rounded-md border bg-muted p-4 text-xs">
                  <div>
                    <strong>Category:</strong> {error.category}
                  </div>
                  <div>
                    <strong>Severity:</strong> {error.severity}
                  </div>
                  {error.status !== undefined && (
                    <div>
                      <strong>Status:</strong> {error.status}
                    </div>
                  )}
                  {error.digest && (
                    <div>
                      <strong>Digest:</strong> {error.digest}
                    </div>
                  )}
                  {error.stack && (
                    <pre className="mt-2 overflow-auto whitespace-pre-wrap wrap-break-word">
                      {error.stack}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}
        </CardContent>

        <CardFooter className="flex flex-col gap-2 sm:flex-row">
          {canRetry && (
            <Button onClick={reset} className="w-full sm:w-auto">
              <RefreshCw className="mr-2 h-4 w-4" />
              Try again
            </Button>
          )}
          {showHomeButton && (
            <Button
              onClick={() => router.push('/')}
              variant={canRetry ? 'outline' : 'default'}
              className="w-full sm:w-auto"
            >
              <Home className="mr-2 h-4 w-4" />
              Go home
            </Button>
          )}
        </CardFooter>
      </Card>
    </div>
  );
}
