'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LanguageSwitch, ThemeToggle } from '@/components/app/Preferences';
import { useCourierApp } from '@/providers/CourierProvider';
import { useCourierMe } from '@/hooks/logistics/queries';
import { useLogout } from '@/hooks/auth/useLogout';
import { useAuthStore } from '@/stores/auth.store';

type PermissionState = 'granted' | 'denied' | 'prompt' | 'unknown';

export default function CourierSettingsPage() {
  const t = useTranslations('app.courier');
  const { user } = useAuthStore();
  const me = useCourierMe();
  const { tracking } = useCourierApp();
  const { mutate: logout } = useLogout();
  const [permission, setPermission] = useState<PermissionState>('unknown');

  useEffect(() => {
    // Reading the permission state never prompts the user.
    navigator.permissions
      ?.query({ name: 'geolocation' })
      .then(p => {
        setPermission(p.state as PermissionState);
        p.onchange = () => setPermission(p.state as PermissionState);
      })
      .catch(() => setPermission('unknown'));
  }, []);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{t('settingsTitle')}</h1>

      <section className="rounded-xl border bg-card p-4 text-sm">
        <p className="font-medium">{me.data?.displayName}</p>
        <p className="text-muted-foreground">{user?.email}</p>
        <p className="text-muted-foreground">{me.data?.organization.name}</p>
      </section>

      <section className="space-y-2 rounded-xl border bg-card p-4 text-sm">
        <h2 className="font-medium">{t('locationTitle')}</h2>
        <p>
          {t('permission')}: <strong>{t(`permissionState.${permission}`)}</strong>
        </p>
        <p>
          {t('sharingNow')}: <strong>{tracking.status === 'active' ? t('yes') : t('no')}</strong>
        </p>
        <p className="text-muted-foreground">{t('locationPolicy')}</p>
        <p className="text-muted-foreground">{t('locationLimits')}</p>
        {permission === 'denied' && <p className="text-destructive">{t('howToEnable')}</p>}
        <Link href="/privacy" className="text-brand hover:underline">
          {t('privacyLink')}
        </Link>
      </section>

      <section className="flex items-center justify-between rounded-xl border bg-card p-4 text-sm">
        <span>{t('display')}</span>
        <div className="flex gap-1">
          <LanguageSwitch />
          <ThemeToggle />
        </div>
      </section>

      <Button variant="outline" size="lg" className="h-12 w-full" onClick={() => logout()}>
        <LogOut /> {t('signOut')}
      </Button>
    </div>
  );
}
