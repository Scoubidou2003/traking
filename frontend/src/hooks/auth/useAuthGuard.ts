import { useState, useCallback } from 'react';
import { useAuthStore } from '@/stores/auth.store';

export function useAuthGuard() {
  const { isAuthenticated } = useAuthStore();
  const [showLoginModal, setShowLoginModal] = useState(false);

  const requireAuth = useCallback(
    <T extends unknown[]>(fn: (...args: T) => void) =>
      (...args: T) => {
        if (!isAuthenticated) {
          setShowLoginModal(true);
          return;
        }
        fn(...args);
      },
    [isAuthenticated]
  );

  return {
    requireAuth,
    showLoginModal,
    closeLoginModal: () => setShowLoginModal(false),
  };
}
