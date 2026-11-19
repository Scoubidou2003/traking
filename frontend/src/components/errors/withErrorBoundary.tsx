import { ComponentType, ReactNode } from 'react';
import { ErrorBoundary } from './ErrorBoundary';
import { AppError, ErrorContext } from '@/lib/errors/errorTypes';

interface WithErrorBoundaryOptions {
  fallback?: (error: AppError, reset: () => void) => ReactNode;
  onError?: (error: Error, errorInfo: React.ErrorInfo) => void;
  context?: ErrorContext;
}

/**
 * HOC that wraps a component in an ErrorBoundary.
 *
 * Usage:
 *   export default withErrorBoundary(MyComponent);
 *   export default withErrorBoundary(MyComponent, { fallback: (err, reset) => <p>Oops</p> });
 */
export function withErrorBoundary<P extends object>(
  WrappedComponent: ComponentType<P>,
  options: WithErrorBoundaryOptions = {}
) {
  const displayName = WrappedComponent.displayName ?? WrappedComponent.name ?? 'Component';

  function WithBoundary(props: P) {
    return (
      <ErrorBoundary
        fallback={options.fallback}
        onError={options.onError}
        context={options.context}
      >
        <WrappedComponent {...props} />
      </ErrorBoundary>
    );
  }

  WithBoundary.displayName = `withErrorBoundary(${displayName})`;
  return WithBoundary;
}
