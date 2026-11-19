'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { CloudOff, MapPin, MapPinOff } from 'lucide-react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { CourierTabBar } from '@/components/layout/AppShell';
import { LogoMark } from '@/components/brand/Logo';
import { CourierProvider, useCourierApp } from '@/providers/CourierProvider';
import { useCourierMe } from '@/hooks/logistics/queries';

function CourierHeader() {
  const t = useTranslations('app.courier');
  const me = useCourierMe();
  const { online, tracking, queued } = useCourierApp();
  const sharing = tracking.status === 'active' || tracking.status === 'requesting';
  return (
    <header className="sticky top-0 z-20 border-b bg-card/95 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="flex h-12 items-center gap-2 px-3">
        <Link href="/courier" className="flex min-w-0 items-center gap-2">
          <LogoMark className="h-7 w-7 shrink-0" />
          <span className="truncate text-sm font-semibold">
            {me.data?.organization.name ?? '…'}
          </span>
        </Link>
        <div className="ml-auto flex items-center gap-1.5 text-xs">
          {!online && (
            <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 font-medium text-warning">
              <CloudOff className="h-3.5 w-3.5" /> {t('offline')}
            </span>
          )}
          {queued.length > 0 && (
            <span className="rounded-full bg-info/15 px-2 py-0.5 font-medium text-info">
              {t('pendingSync', { count: queued.length })}
            </span>
          )}
          {/* Always visible while the position is shared: tracking is never silent. */}
          {sharing ? (
            <Link
              href="/courier/tour"
              className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 font-medium text-success"
            >
              <MapPin className="h-3.5 w-3.5 animate-pulse" /> {t('gpsOn')}
            </Link>
          ) : tracking.status === 'denied' ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-destructive/15 px-2 py-0.5 font-medium text-destructive">
              <MapPinOff className="h-3.5 w-3.5" /> {t('gpsDenied')}
            </span>
          ) : null}
        </div>
      </div>
    </header>
  );
}

export default function CourierLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute space="courier">
      <CourierProvider>
        <div className="min-h-dvh bg-background pb-[calc(4rem+env(safe-area-inset-bottom))]">
          <CourierHeader />
          <main className="mx-auto max-w-xl px-3 py-4">{children}</main>
          <CourierTabBar />
        </div>
      </CourierProvider>
    </ProtectedRoute>
  );
}
