'use client';

import { ReactNode } from 'react';
import { ErrorBoundary } from '@/components/errors/ErrorBoundary';

interface ErrorBoundaryProviderProps {
  children: ReactNode;
}

/**
 * App-level error boundary. Place this high in the tree (e.g. in layout.tsx)
 * to catch any unhandled client-side errors.
 */
export function ErrorBoundaryProvider({ children }: ErrorBoundaryProviderProps) {
  return <ErrorBoundary context={{ segment: 'app' }}>{children}</ErrorBoundary>;
}
