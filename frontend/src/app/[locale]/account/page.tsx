'use client';

import { useTranslations } from 'next-intl';
import { AuthCard } from '@/components/auth/AuthCard';
import { Button } from '@/components/ui/button';
import { useLogout } from '@/hooks/auth/useLogout';
import { useAuthStore } from '@/stores/auth.store';

/** Signed in, but no role grants access to any space yet. */
export default function AccountPage() {
  const t = useTranslations('app.auth');
  const { user } = useAuthStore();
  const { mutate: logout } = useLogout();
  return (
    <AuthCard title={t('noAccessTitle')} description={t('noAccessBody')}>
      <p className="text-sm text-muted-foreground">{user?.email}</p>
      <Button variant="outline" className="w-full" onClick={() => logout()}>
        {t('signOut')}
      </Button>
    </AuthCard>
  );
}
