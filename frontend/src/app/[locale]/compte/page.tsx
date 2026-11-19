'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowRight, PackagePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState } from '@/components/app/states';
import { Reveal } from '@/components/marketing/Motion';
import { ShipmentStatusBadge } from '@/components/shipments/StatusBadge';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { formatDate } from '@/lib/logistics/format';
import { formatMoney } from '@/components/marketing/booking/useBookingDraft';

const ACTIVE = [
  'CREATED',
  'PICKUP_PENDING',
  'PICKED_UP',
  'AT_ORIGIN_HUB',
  'IN_TRANSIT',
  'AT_DESTINATION_HUB',
  'ASSIGNED_TO_COURIER',
  'OUT_FOR_DELIVERY',
  'DELIVERY_ATTEMPTED',
  'ON_HOLD',
];

export default function CustomerHomePage() {
  const t = useTranslations('app.customerSpace');
  const ts = useTranslations('app.send.service');
  const locale = useLocale();
  const shipments = useQuery({
    queryKey: ['me', 'shipments'],
    queryFn: logisticsApi.myShipments,
    refetchInterval: 60_000,
    meta: { silent: true },
  });
  const list = shipments.data ?? [];
  const active = list.filter(s => ACTIVE.includes(s.status));

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { label: t('statActive'), value: active.length },
          { label: t('statDelivered'), value: list.filter(s => s.status === 'DELIVERED').length },
          { label: t('statTotal'), value: list.length },
        ].map((s, i) => (
          <Reveal key={s.label} delay={i * 70} className="rounded-2xl border bg-card p-5">
            <p className="text-sm text-muted-foreground">{s.label}</p>
            <p className="mt-1 text-3xl font-semibold tabular-nums">{s.value}</p>
          </Reveal>
        ))}
      </div>

      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t('myShipments')}</h1>
        <Button asChild>
          <Link href="/envoyer">
            <PackagePlus /> {t('newShipment')}
          </Link>
        </Button>
      </div>

      {shipments.isLoading &&
        [0, 1, 2].map(i => <div key={i} className="h-24 animate-pulse rounded-2xl bg-muted" />)}
      {shipments.isError && (
        <ErrorState error={shipments.error} onRetry={() => shipments.refetch()} />
      )}
      {shipments.data && list.length === 0 && (
        <EmptyState
          className="rounded-2xl border bg-card"
          title={t('empty')}
          description={t('emptyHint')}
          action={
            <Button asChild>
              <Link href="/envoyer">{t('sendFirst')}</Link>
            </Button>
          }
        />
      )}
      <ul className="space-y-3">
        {list.map((s, i) => (
          <Reveal as="li" key={s.id} delay={Math.min(i, 8) * 40}>
            <Link
              href={`/compte/envois/${s.id}`}
              className="ht-lift group flex flex-wrap items-center gap-4 rounded-2xl border bg-card p-4"
            >
              <div className="min-w-0 flex-1">
                <p className="font-code font-semibold">{s.trackingNumber}</p>
                <p className="text-sm text-muted-foreground">
                  {t('to', { name: s.recipient.name, city: s.recipient.city })} · {s.tenant.name} ·{' '}
                  {ts(s.serviceLevel)}
                </p>
                <p className="text-xs text-muted-foreground">{formatDate(s.createdAt, locale)}</p>
              </div>
              {s.quotedPriceMinor != null && s.currency && (
                <span className="text-sm font-medium">
                  {formatMoney(s.quotedPriceMinor / 100, s.currency, locale)}
                </span>
              )}
              <ShipmentStatusBadge status={s.status} />
              <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-1" />
            </Link>
          </Reveal>
        ))}
      </ul>
    </div>
  );
}
