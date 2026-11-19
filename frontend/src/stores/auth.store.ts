import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import type { AuthUser } from '@/types/auth/authUser';

interface AuthState {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isAuthReady: boolean;
  setUser: (user: AuthUser | null) => void;
  setAuthReady: (ready: boolean) => void;
  logout: () => void;
}

/**
 * Session state. Not persisted to browser storage: on reload the session is
 * rebuilt from the HttpOnly refresh cookie (see useAuthInitializer), so no
 * identity or permission data lingers in localStorage after sign-out.
 */
export const useAuthStore = create<AuthState>()(
  devtools(
    set => ({
      user: null,
      isAuthenticated: false,
      isAuthReady: false,

      setUser: user => set({ user, isAuthenticated: !!user }),

      setAuthReady: ready => set({ isAuthReady: ready }),

      logout: () => set({ user: null, isAuthenticated: false, isAuthReady: true }),
    }),
    { name: 'AuthStore' }
  )
);
