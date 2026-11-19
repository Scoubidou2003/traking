'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuthStore } from '@/stores/auth.store';
import { canEnter, homePathFor, type Space } from '@/lib/logistics/access';

/**
 * Client-side gate for a space. It only avoids rendering screens the user
 * cannot use — the API remains the authority on every request.
 */
export function ProtectedRoute({ children, space }: { children: React.ReactNode; space?: Space }) {
  const router = useRouter();
  const pathname = usePathname();
  const { isAuthenticated, isAuthReady, user } = useAuthStore();

  const allowed =
    !!user && !user.mustChangePassword && (space === undefined || canEnter(user, space));

  useEffect(() => {
    if (!isAuthReady) return;
    if (!isAuthenticated || !user) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    if (!allowed) router.replace(homePathFor(user));
  }, [isAuthReady, isAuthenticated, user, allowed, router, pathname]);

  if (!isAuthReady || !allowed) {
    return (
      <div
        className="flex min-h-screen items-center justify-center"
        role="status"
        aria-live="polite"
      >
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand border-t-transparent" />
      </div>
    );
  }

  return <>{children}</>;
}
