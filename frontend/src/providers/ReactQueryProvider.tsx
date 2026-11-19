'use client';

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { useState } from 'react';
import { isDevelopment } from '@/lib/env';
import { classifyError } from '@/lib/errors/errorClassifier';
import { ErrorLogger } from '@/lib/errors/errorLogger';
import { ErrorCategory, ErrorSeverity } from '@/lib/errors/errorTypes';
import { toastService } from '@/lib/toast/toastService';

// Singleton for use outside of React (e.g. in service functions)
let globalQueryClient: QueryClient | null = null;

function formatQueryKey(queryKey: readonly unknown[]): string {
  return queryKey.map(k => (typeof k === 'object' ? JSON.stringify(k) : String(k))).join('.');
}

function makeQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (query.meta?.silent) return;

        const classified = classifyError(error);
        const queryKeyStr = formatQueryKey(query.queryKey);

        if (classified.category !== ErrorCategory.AUTH) {
          ErrorLogger.log(classified, {
            type: 'query',
            queryKey: queryKeyStr,
            route: typeof window !== 'undefined' ? window.location.pathname : 'server',
          });
          toastService.error(
            isDevelopment ? `${classified.message} (query: ${queryKeyStr})` : classified.message
          );
        }
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, mutation) => {
        if (mutation.meta?.silent) return;

        const classified = classifyError(error);
        const mutationKeyStr = mutation.options.mutationKey
          ? formatQueryKey(mutation.options.mutationKey)
          : 'anonymous';

        if (classified.category !== ErrorCategory.AUTH) {
          ErrorLogger.log(classified, {
            type: 'mutation',
            mutationKey: mutationKeyStr,
            route: typeof window !== 'undefined' ? window.location.pathname : 'server',
          });
          toastService.error(
            isDevelopment
              ? `${classified.message} (mutation: ${mutationKeyStr})`
              : classified.message
          );
        }
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 0,
        gcTime: 5 * 60 * 1000,
        refetchOnWindowFocus: false,
        retry: 1,
        // FATAL errors are thrown to the nearest ErrorBoundary; others are handled via toast
        throwOnError: error => classifyError(error).severity === ErrorSeverity.FATAL,
      },
      mutations: {
        retry: false,
        throwOnError: error => classifyError(error).severity === ErrorSeverity.FATAL,
      },
    },
  });
}

export function getQueryClient() {
  if (typeof window === 'undefined') {
    return makeQueryClient();
  }
  if (!globalQueryClient) {
    globalQueryClient = makeQueryClient();
  }
  return globalQueryClient;
}

export function ReactQueryProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => getQueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
  );
}
