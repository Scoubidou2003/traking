'use client';

import { Component, ReactNode, useCallback, useState } from 'react';
import { classifyError } from '@/lib/errors/errorClassifier';
import { ErrorLogger } from '@/lib/errors/errorLogger';
import { AppError, ErrorContext } from '@/lib/errors/errorTypes';
import { ErrorFallback } from './ErrorFallback';

// ─── Class-based ErrorBoundary ───────────────────────────────────────────────

interface ErrorBoundaryProps {
  children: ReactNode;
  /** Render a custom fallback instead of the default ErrorFallback UI. */
  fallback?: (error: AppError, reset: () => void) => ReactNode;
  /** Called when an error is caught, useful for custom side-effects. */
  onError?: (error: Error, errorInfo: React.ErrorInfo) => void;
  /** Extra context attached to the error log entry. */
  context?: ErrorContext;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: AppError | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error: classifyError(error) };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    const classified = classifyError(error);
    ErrorLogger.log(classified, {
      ...this.props.context,
      componentStack: errorInfo.componentStack ?? undefined,
    });
    this.props.onError?.(error, errorInfo);
  }

  reset = (): void => {
    this.setState({ hasError: false, error: null });
  };

  render(): ReactNode {
    if (this.state.hasError && this.state.error) {
      if (this.props.fallback) {
        return this.props.fallback(this.state.error, this.reset);
      }
      return <ErrorFallback error={this.state.error} reset={this.reset} />;
    }
    return this.props.children;
  }
}

// ─── useErrorHandler ─────────────────────────────────────────────────────────
// Lets function components throw errors into the nearest ErrorBoundary
// from async handlers or event callbacks.
//
// Usage:
//   const handleError = useErrorHandler();
//   const onClick = async () => { try { ... } catch (e) { handleError(e); } };

export function useErrorHandler() {
  const [, setState] = useState<unknown>();
  return useCallback((error: unknown) => {
    setState(() => {
      throw error;
    });
  }, []);
}
