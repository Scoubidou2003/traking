'use client';

import { useEffect } from 'react';
import { useAuthStore } from '@/stores/auth.store';
import { authService } from '@/services/auth/authService';

/** Set by the server next to the HttpOnly refresh cookie (see server auth.http.ts). */
const SESSION_HINT = 'ht_session';

function hasSessionHint(): boolean {
  return document.cookie.split('; ').some(c => c.startsWith(`${SESSION_HINT}=`));
}

function clearSessionHint(): void {
  document.cookie = `${SESSION_HINT}=; path=/; max-age=0; samesite=lax`;
}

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
      // Never signed in on this browser (or signed out): nothing to restore,
      // and no failed /auth/refresh request on every page view.
      if (!hasSessionHint()) {
        if (!cancelled) {
          logout();
          setAuthReady(true);
        }
        return;
      }
      try {
        await authService.refresh();
        const me = await authService.me();
        if (!cancelled) setUser(me);
      } catch {
        // Expired session: forget the hint so the next pages skip the call.
        clearSessionHint();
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
