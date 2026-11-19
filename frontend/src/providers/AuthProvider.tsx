'use client';

import { useAuthInitializer } from '@/hooks/auth/useAuthInitializer';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  useAuthInitializer();
  return <>{children}</>;
}
