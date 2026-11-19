'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { Gamepad2, Phone, RadioTower } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ErrorState, LoadingRows, PageHeader } from '@/components/app/states';
import { MapView, type MapMarker } from '@/components/map/MapView';
import { TourStatusBadge } from '@/components/shipments/StatusBadge';
import { useLiveCouriers, useSimulatorStatus } from '@/hooks/logistics/queries';
import { DriveSimulator } from '@/components/map/DriveSimulator';
import { useAuthStore } from '@/stores/auth.store';
import { can, Perm } from '@/lib/logistics/access';
import { formatRelative } from '@/lib/logistics/format';

/**
 * Live view of couriers on tour. Positions come only from tours in progress
 * (the API refuses fixes outside a tracked tour); a fix older than 5 minutes is
 * flagged stale. Refreshed every 20 s by polling.
 */
export default function LiveMapPage() {
  const t = useTranslations('app.map');
  const locale = useLocale();
  const live = useLiveCouriers();
  const { user } = useAuthStore();
  const simulator = useSimulatorStatus(can(user, Perm.TOURS_MANAGE));
  const [drivingTourId, setDriving] = useState<string | null>(null);
  const driving = live.data?.find(l => l.tour.id === drivingTourId);

  const markers: MapMarker[] = (live.data ?? [])
    .filter(l => l.position)
    .map(l => ({
      id: l.courier.id,
      latitude: l.position!.latitude,
      longitude: l.position!.longitude,
      accuracyM: l.position!.accuracyM,
      tone: l.position!.stale ? 'stale' : 'live',
      label: `${l.courier.displayName} · ${formatRelative(l.position!.ageSeconds, locale)}`,
      details: (
        <div className="space-y-0.5 text-xs">
          <p className="font-semibold">{l.courier.displayName}</p>
          <p>
            {l.tour.code} · {l.stops.delivered}/{l.stops.total}
          </p>
          {l.position!.accuracyM != null && <p>± {Math.round(l.position!.accuracyM)} m</p>}
        </div>
      ),
    }));

  return (
    <div className="space-y-4">
      <PageHeader title={t('title')} description={t('subtitle')} />
      {live.isLoading && <LoadingRows rows={4} />}
      {live.isError && <ErrorState error={live.error} onRetry={() => live.refetch()} />}
      {driving && (
        <section className="rounded-lg border-2 border-brand/40 bg-card p-4">
          {/* Keyed on the tour: switching vehicle restarts the simulation. */}
          <DriveSimulator key={driving.tour.id} live={driving} onClose={() => setDriving(null)} />
        </section>
      )}
      {live.data && !driving && (
        <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
          <MapView
            markers={markers}
            className="h-[60vh] min-h-80"
            emptyMessage={t('noPositions')}
          />
          <div className="space-y-2">
            {live.data.length === 0 && (
              <p className="rounded-lg border bg-card p-6 text-center text-sm text-muted-foreground">
                {t('noTours')}
              </p>
            )}
            {live.data.map(l => (
              <div key={l.tour.id} className="rounded-lg border bg-card p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium">{l.courier.displayName}</p>
                  <TourStatusBadge status={l.tour.status} />
                </div>
                <Link
                  href={`/dashboard/tours/${l.tour.id}`}
                  className="font-code text-xs text-brand hover:underline"
                >
                  {l.tour.code}
                </Link>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t('progress', {
                    delivered: l.stops.delivered,
                    failed: l.stops.failed,
                    total: l.stops.total,
                  })}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  {!l.tour.trackingActive ? (
                    <Badge tone="neutral">{t('sharingOff')}</Badge>
                  ) : !l.position ? (
                    <Badge tone="warning">{t('noFixYet')}</Badge>
                  ) : l.position.stale ? (
                    <Badge tone="warning">
                      {t('stale', { ago: formatRelative(l.position.ageSeconds, locale) })}
                    </Badge>
                  ) : (
                    <Badge tone="success" dot>
                      <RadioTower className="h-3 w-3" />{' '}
                      {formatRelative(l.position.ageSeconds, locale)}
                    </Badge>
                  )}
                  {simulator.data?.enabled &&
                    l.tour.status === 'IN_PROGRESS' &&
                    l.tour.trackingActive && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-xs"
                        onClick={() => setDriving(l.tour.id)}
                      >
                        <Gamepad2 /> {t('drive')}
                      </Button>
                    )}
                  {l.courier.phone && (
                    <a
                      href={`tel:${l.courier.phone}`}
                      className="inline-flex items-center gap-1 text-brand"
                    >
                      <Phone className="h-3 w-3" /> {l.courier.phone}
                    </a>
                  )}
                </div>
              </div>
            ))}
            <p className="px-1 text-xs text-muted-foreground">{t('disclaimer')}</p>
          </div>
        </div>
      )}
    </div>
  );
}
