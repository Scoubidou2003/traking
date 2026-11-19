'use client';

import { useEffect } from 'react';
import { useAuthStore } from '@/stores/auth.store';
import { authService } from '@/services/auth/authService';

/**
 * Rebuilds the session on page load: the access token only lives in memory, so
 * a reload always starts by trading the HttpOnly refresh cookie for a new one.
 * No cookie (or an expired one) simply means "signed out".
 */
export function useAuthInitializer() {
  const { setUser, setAuthReady, logout } = useAuthStore();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await authService.refresh();
        const me = await authService.me();
        if (!cancelled) setUser(me);
      } catch {
        if (!cancelled) logout();
      } finally {
        if (!cancelled) setAuthReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [setUser, setAuthReady, logout]);
}
