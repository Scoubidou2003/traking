'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ErrorState, LoadingRows } from '@/components/app/states';
import { TourControls } from '@/components/courier/TourControls';
import { ShipmentStatusBadge } from '@/components/shipments/StatusBadge';
import { MapView } from '@/components/map/MapView';
import { useCourierApp } from '@/providers/CourierProvider';
import { useMyTour, useMyTours } from '@/hooks/logistics/queries';

export default function CourierTourPage() {
  const t = useTranslations('app.courier');
  const tours = useMyTours();
  const { activeTour } = useCourierApp();
  const current =
    activeTour ?? tours.data?.find(x => x.status === 'PLANNED' || x.status === 'READY') ?? null;
  const detail = useMyTour(current?.id ?? null);

  if (tours.isLoading) return <LoadingRows rows={4} />;
  if (tours.isError) return <ErrorState error={tours.error} onRetry={() => tours.refetch()} />;
  if (!current) {
    return (
      <div className="rounded-xl border bg-card p-6 text-center">
        <p className="font-medium">{t('noTour')}</p>
        <p className="mt-1 text-sm text-muted-foreground">{t('noTourHint')}</p>
      </div>
    );
  }

  const stops = detail.data?.stops ?? [];
  const markers = stops
    .filter(s => s.shipment.recipient.latitude != null && s.shipment.recipient.longitude != null)
    .map(s => ({
      id: s.id,
      latitude: s.shipment.recipient.latitude!,
      longitude: s.shipment.recipient.longitude!,
      label: `${s.sequence}. ${s.shipment.recipient.name}`,
      tone: (s.status === 'DELIVERED' ? 'done' : 'stop') as 'done' | 'stop',
    }));

  return (
    <div className="space-y-4">
      <TourControls tour={current} />
      {markers.length > 0 && <MapView markers={markers} className="h-64" />}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground">
          {t('stopsTitle', { count: stops.length })}
        </h2>
        {detail.isLoading && <LoadingRows rows={3} />}
        <ol className="space-y-2">
          {stops.map(s => (
            <li key={s.id}>
              <Link
                href={`/courier/missions/${s.shipment.id}`}
                className="flex items-center gap-3 rounded-xl border bg-card p-3"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold">
                  {s.sequence}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{s.shipment.recipient.name}</p>
                  <p className="truncate text-sm text-muted-foreground">
                    {s.shipment.recipient.addressLine1}, {s.shipment.recipient.city}
                  </p>
                </div>
                <ShipmentStatusBadge status={s.shipment.status} />
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
