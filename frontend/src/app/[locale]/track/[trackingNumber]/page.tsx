'use client';

import { use } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import {
  CalendarClock,
  CheckCircle2,
  CircleSlash,
  MapPin,
  PackageSearch,
  Undo2,
} from 'lucide-react';
import { PublicLayout } from '@/components/app/PublicLayout';
import { TrackingSearch } from '@/components/app/TrackingSearch';
import { ShipmentStatusBadge } from '@/components/shipments/StatusBadge';
import { ErrorState } from '@/components/app/states';
import { LiveDelivery } from '@/components/tracking/LiveDelivery';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { apiError, formatDate, formatDateTime } from '@/lib/logistics/format';

export default function TrackingResultPage({
  params,
}: {
  params: Promise<{ trackingNumber: string }>;
}) {
  const { trackingNumber } = use(params);
  const number = decodeURIComponent(trackingNumber).toUpperCase();
  const t = useTranslations('app.public');
  const ts = useTranslations('app.status');
  const locale = useLocale();

  const query = useQuery({
    queryKey: ['public-tracking', number],
    queryFn: () => logisticsApi.track(number),
    retry: (count, err) =>
      apiError(err).status !== 404 && apiError(err).status !== 429 && count < 2,
    meta: { silent: true },
  });

  const notFound = query.isError && apiError(query.error).status === 404;
  const throttled = query.isError && apiError(query.error).status === 429;
  const data = query.data;
  // Display in the carrier's zone so dates match what its staff and couriers see.
  const tz = data?.timezone;

  return (
    <PublicLayout>
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-10">
        <TrackingSearch initial={number} size="md" />

        {query.isLoading && (
          <div
            className="h-48 animate-pulse rounded-lg border bg-muted"
            role="status"
            aria-label={t('loading')}
          />
        )}

        {notFound && (
          <div className="rounded-lg border bg-card p-8 text-center">
            <PackageSearch className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
            <p className="font-medium">{t('notFoundTitle')}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t('notFoundBody')}</p>
          </div>
        )}
        {throttled && (
          <div className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">
            {t('throttled')}
          </div>
        )}
        {query.isError && !notFound && !throttled && (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        )}

        {data && (
          <article className="overflow-hidden rounded-lg border bg-card">
            <header className="flex flex-col gap-3 border-b p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs uppercase tracking-wide text-muted-foreground">
                  {t('trackingNumber')}
                </p>
                <p className="font-code text-lg font-semibold">{data.trackingNumber}</p>
                <p className="text-sm text-muted-foreground">
                  {t('carriedBy', { carrier: data.carrier })}
                </p>
              </div>
              <ShipmentStatusBadge status={data.status} />
            </header>

            <div className="grid gap-4 border-b p-5 sm:grid-cols-3">
              <div>
                <p className="text-xs text-muted-foreground">{t('from')}</p>
                {data.origin ? (
                  <>
                    <p className="font-medium">{data.origin.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {t('agency')} · {data.origin.city} ({data.origin.countryCode})
                    </p>
                  </>
                ) : (
                  <p className="font-medium">—</p>
                )}
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{t('to')}</p>
                {data.destination.kind === 'RELAY' ? (
                  <>
                    <p className="font-medium">{data.destination.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {t('relayCollect')}
                      {data.destination.addressLine1 && ` · ${data.destination.addressLine1}`}
                      {' · '}
                      {[data.destination.postalCode, data.destination.city]
                        .filter(Boolean)
                        .join(' ')}{' '}
                      ({data.destination.countryCode})
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-medium">
                      {data.destination.city} ({data.destination.countryCode})
                    </p>
                    <p className="text-sm text-muted-foreground">{t('homeDelivery')}</p>
                  </>
                )}
              </div>
              <div>
                <p className="text-xs text-muted-foreground">
                  {data.deliveredAt ? t('deliveredOn') : t('estimatedDelivery')}
                </p>
                <p className="font-medium">
                  {data.deliveredAt
                    ? formatDateTime(data.deliveredAt, locale, tz)
                    : data.estimatedDeliveryAt
                      ? formatDate(data.estimatedDeliveryAt, locale, tz)
                      : t('noEstimate')}
                </p>
              </div>
            </div>

            {data.status === 'DELIVERED' && (
              <Banner icon={CheckCircle2} tone="success" text={t('bannerDelivered')} />
            )}
            {data.status === 'CANCELLED' && (
              <Banner icon={CircleSlash} tone="neutral" text={t('bannerCancelled')} />
            )}
            {(data.status === 'RETURN_IN_PROGRESS' || data.status === 'RETURNED_TO_SENDER') && (
              <Banner icon={Undo2} tone="warning" text={t('bannerReturned')} />
            )}
            {data.status === 'OUT_FOR_DELIVERY' && (
              <Banner icon={CalendarClock} tone="progress" text={t('bannerOutForDelivery')} />
            )}

            {!['DELIVERED', 'CANCELLED', 'RETURNED_TO_SENDER', 'RETURN_IN_PROGRESS'].includes(
              data.status
            ) && (
              <LiveDelivery
                trackingNumber={data.trackingNumber}
                outForDelivery={data.status === 'OUT_FOR_DELIVERY'}
              />
            )}

            <section className="border-t p-5">
              <h2 className="mb-4 text-sm font-semibold">{t('history')}</h2>
              <ol className="relative space-y-5 border-l pl-6">
                {[...data.events].reverse().map((e, i) => (
                  <li key={`${e.occurredAt}-${i}`} className="relative">
                    <span
                      className={
                        i === 0
                          ? 'absolute -left-[1.95rem] top-1 h-3.5 w-3.5 rounded-full border-2 border-card bg-brand'
                          : 'absolute -left-[1.85rem] top-1.5 h-2.5 w-2.5 rounded-full bg-border'
                      }
                      aria-hidden="true"
                    />
                    <p className={i === 0 ? 'font-medium' : ''}>{ts(e.status)}</p>
                    <p className="text-sm text-muted-foreground">
                      {formatDateTime(e.occurredAt, locale, tz)}
                      {e.city && (
                        <>
                          {' · '}
                          <MapPin className="inline h-3 w-3" /> {e.city}
                        </>
                      )}
                    </p>
                  </li>
                ))}
              </ol>
            </section>
          </article>
        )}
      </div>
    </PublicLayout>
  );
}

function Banner({
  icon: Icon,
  text,
  tone,
}: {
  icon: React.ComponentType<{ className?: string }>;
  text: string;
  tone: 'success' | 'warning' | 'neutral' | 'progress';
}) {
  const cls = {
    success: 'bg-success/10 text-success',
    warning: 'bg-warning/10 text-warning',
    neutral: 'bg-muted text-muted-foreground',
    progress: 'bg-accent text-accent-foreground',
  }[tone];
  return (
    <div className={`flex items-center gap-2 border-b px-5 py-3 text-sm font-medium ${cls}`}>
      <Icon className="h-4 w-4" /> {text}
    </div>
  );
}
