'use client';

import { useTranslations } from 'next-intl';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';

export default function PlatformLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations('app.platform');
  return (
    <ProtectedRoute space="platform">
      <AppShell space="platform" title={t('consoleName')}>
        {children}
      </AppShell>
    </ProtectedRoute>
  );
}
