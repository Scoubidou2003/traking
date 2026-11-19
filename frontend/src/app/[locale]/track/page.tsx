'use client';

import { useTranslations } from 'next-intl';
import { PublicLayout } from '@/components/app/PublicLayout';
import { TrackingSearch } from '@/components/app/TrackingSearch';

export default function TrackPage() {
  const t = useTranslations('app.public');
  return (
    <PublicLayout>
      <div className="mx-auto max-w-2xl px-4 py-16">
        <h1 className="text-2xl font-semibold tracking-tight">{t('trackTitle')}</h1>
        <p className="mb-6 mt-1 text-muted-foreground">{t('trackingHint')}</p>
        <TrackingSearch />
      </div>
    </PublicLayout>
  );
}
