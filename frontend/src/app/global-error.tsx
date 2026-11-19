'use client';

import { useEffect } from 'react';
import { RefreshCw } from 'lucide-react';

/**
 * Last-resort error handler for catastrophic failures above the root layout.
 * Must render its own <html> and <body> tags — cannot use shadcn or layout components.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.warn('Global error caught:', error);
    try {
      localStorage.setItem(
        'global_error',
        JSON.stringify({
          timestamp: new Date().toISOString(),
          message: error.message,
          digest: error.digest,
          stack: error.stack,
        })
      );
    } catch {
      // ignore localStorage errors
    }
  }, [error]);

  return (
    <html>
      <body>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '100vh',
            padding: '1rem',
            fontFamily: 'system-ui, -apple-system, sans-serif',
          }}
        >
          <div
            style={{
              maxWidth: '600px',
              width: '100%',
              padding: '2rem',
              border: '1px solid #e5e7eb',
              borderRadius: '0.5rem',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>⚠️</div>
            <h1
              style={{
                fontSize: '1.5rem',
                fontWeight: 'bold',
                marginBottom: '0.5rem',
                color: '#111827',
              }}
            >
              Something went wrong
            </h1>
            <p style={{ color: '#6b7280', marginBottom: '2rem' }}>
              A critical error occurred. Please try reloading the page.
            </p>
            {error.digest && (
              <p style={{ fontSize: '0.875rem', color: '#9ca3af', marginBottom: '1rem' }}>
                Error ID: {error.digest}
              </p>
            )}
            <button
              onClick={reset}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.75rem 1.5rem',
                backgroundColor: '#3b82f6',
                color: 'white',
                border: 'none',
                borderRadius: '0.375rem',
                fontSize: '1rem',
                fontWeight: '500',
                cursor: 'pointer',
              }}
              onMouseOver={e => {
                e.currentTarget.style.backgroundColor = '#2563eb';
              }}
              onMouseOut={e => {
                e.currentTarget.style.backgroundColor = '#3b82f6';
              }}
            >
              <RefreshCw size={16} />
              Reload Page
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
