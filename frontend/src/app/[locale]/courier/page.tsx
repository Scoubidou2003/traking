'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ChevronRight, ScanLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ErrorState, LoadingRows } from '@/components/app/states';
import { TourControls } from '@/components/courier/TourControls';
import { MissionCard } from '@/components/courier/MissionCard';
import { useCourierApp } from '@/providers/CourierProvider';
import { useCourierMe, useMissions, useMyTours } from '@/hooks/logistics/queries';

export default function CourierHomePage() {
  const t = useTranslations('app.courier');
  const me = useCourierMe();
  const tours = useMyTours();
  const missions = useMissions();
  const { activeTour } = useCourierApp();

  const upcoming = tours.data?.filter(x => x.status === 'PLANNED' || x.status === 'READY') ?? [];
  const current = activeTour ?? upcoming[0] ?? null;
  const next = missions.data?.find(m => m.status === 'OUT_FOR_DELIVERY') ?? missions.data?.[0];

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-muted-foreground">{t('hello')}</p>
        <h1 className="text-xl font-semibold">{me.data?.displayName ?? '…'}</h1>
      </div>

      {(tours.isLoading || me.isLoading) && <LoadingRows rows={3} />}
      {tours.isError && <ErrorState error={tours.error} onRetry={() => tours.refetch()} />}

      {tours.data && !current && (
        <div className="rounded-xl border bg-card p-6 text-center">
          <p className="font-medium">{t('noTour')}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t('noTourHint')}</p>
        </div>
      )}
      {current && <TourControls tour={current} />}
      {current && (
        <Link
          href="/courier/tour"
          className="flex items-center justify-between rounded-xl border bg-card px-4 py-3 text-sm font-medium"
        >
          {t('seeTour')} <ChevronRight className="h-4 w-4" />
        </Link>
      )}

      {next && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-muted-foreground">{t('nextStop')}</h2>
          <MissionCard mission={next} />
        </section>
      )}

      <Button asChild variant="outline" size="lg" className="h-14 w-full text-base">
        <Link href="/courier/scan">
          <ScanLine /> {t('scanParcel')}
        </Link>
      </Button>
    </div>
  );
}
