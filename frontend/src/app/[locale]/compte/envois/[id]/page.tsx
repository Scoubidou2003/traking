'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowLeft, ExternalLink, MapPin, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/app/states';
import { LogoMark } from '@/components/brand/Logo';
import { FormError } from '@/components/auth/AuthCard';
import { ShipmentStatusBadge } from '@/components/shipments/StatusBadge';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { apiError, formatDate, formatDateTime } from '@/lib/logistics/format';
import { formatMoney } from '@/components/marketing/booking/useBookingDraft';

export default function CustomerShipmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations('app.customerSpace');
  const ts = useTranslations('app.status');
  const tsv = useTranslations('app.send.service');
  const locale = useLocale();
  const qc = useQueryClient();
  const shipment = useQuery({
    queryKey: ['me', 'shipment', id],
    queryFn: () => logisticsApi.myShipment(id),
    meta: { silent: true },
  });
  const qr = useQuery({
    queryKey: ['me', 'qr', id],
    queryFn: () => logisticsApi.myShipmentQr(id),
    meta: { silent: true },
  });
  const [error, setError] = useState<string | null>(null);

  if (shipment.isLoading) return <div className="h-64 animate-pulse rounded-2xl bg-muted" />;
  if (shipment.isError || !shipment.data)
    return <ErrorState error={shipment.error} onRetry={() => shipment.refetch()} />;
  const s = shipment.data;
  const cancellable = s.status === 'CREATED' || s.status === 'PICKUP_PENDING';

  return (
    <div className="space-y-6">
      <Link
        href="/compte"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> {t('myShipments')}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border bg-card p-5">
        <div>
          <p className="font-code text-xl font-semibold">{s.trackingNumber}</p>
          <p className="text-sm text-muted-foreground">
            {s.tenant.name} · {tsv(s.serviceLevel)} · {formatDate(s.createdAt, locale)}
          </p>
          {s.quotedPriceMinor != null && s.currency && (
            <p className="mt-1 text-sm">
              {t('price')}:{' '}
              <strong>{formatMoney(s.quotedPriceMinor / 100, s.currency, locale)}</strong>{' '}
              <span className="text-muted-foreground">({t('payOnHandover')})</span>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ShipmentStatusBadge status={s.status} />
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer /> {t('printLabel')}
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href={`/track/${s.trackingNumber}`} target="_blank" rel="noreferrer">
              <ExternalLink /> {t('tracking')}
            </a>
          </Button>
          {cancellable && (
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive"
              onClick={async () => {
                if (!window.confirm(t('cancelConfirm'))) return;
                try {
                  await logisticsApi.cancelMyShipment(id);
                  await qc.invalidateQueries({ queryKey: ['me'] });
                } catch (err) {
                  setError(apiError(err).message);
                }
              }}
            >
              {t('cancel')}
            </Button>
          )}
        </div>
      </div>
      <FormError message={error} />

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border bg-card p-5">
          <h2 className="mb-3 font-semibold">{t('nextStep')}</h2>
          <p className="text-sm text-muted-foreground">
            {s.status === 'CANCELLED'
              ? t('cancelled')
              : s.pickupRequested && s.status === 'PICKUP_PENDING'
                ? t('waitPickup')
                : s.status === 'CREATED' && s.originAgency
                  ? t('dropAt', {
                      name: s.originAgency.name,
                      address: [s.originAgency.addressLine1, s.originAgency.city]
                        .filter(Boolean)
                        .join(', '),
                    })
                  : t('onItsWay')}
          </p>
          {s.destinationAgency && (
            <p className="mt-3 flex items-start gap-2 text-sm">
              <MapPin className="mt-0.5 h-4 w-4 text-brand" />
              {t('collectAt', { name: s.destinationAgency.name, city: s.destinationAgency.city })}
            </p>
          )}
          <h3 className="mb-2 mt-5 text-sm font-semibold">{t('history')}</h3>
          <ol className="space-y-2 border-l pl-4 text-sm">
            {[...(s.events ?? [])].reverse().map((e, i) => (
              <li key={`${e.occurredAt}-${i}`}>
                <p className={i === 0 ? 'font-medium' : ''}>{e.toStatus ? ts(e.toStatus) : '—'}</p>
                <p className="text-xs text-muted-foreground">
                  {formatDateTime(e.occurredAt, locale)}
                  {e.city && ` · ${e.city}`}
                </p>
              </li>
            ))}
          </ol>
        </section>

        {/* Printable label — the only part kept by the print stylesheet. */}
        <section className="print-area flex justify-center">
          <div className="flex w-full max-w-sm flex-col border-2 border-black bg-white p-4 text-black">
            <div className="flex items-center justify-between border-b-2 border-black pb-2">
              <span className="flex items-center gap-2 text-sm font-bold">
                <LogoMark className="h-7 w-7" /> {s.tenant.name}
              </span>
              <span className="text-xs font-bold">{tsv(s.serviceLevel).toUpperCase()}</span>
            </div>
            <div className="flex items-center gap-3 border-b-2 border-black py-3">
              {qr.data ? (
                <div
                  className="h-28 w-28 shrink-0 [&>svg]:h-full [&>svg]:w-full"
                  dangerouslySetInnerHTML={{ __html: qr.data }}
                />
              ) : (
                <div className="h-28 w-28 animate-pulse bg-gray-200" />
              )}
              <div className="min-w-0">
                <p className="text-[10px] uppercase">{t('labelTracking')}</p>
                <p className="font-code break-all font-bold">{s.trackingNumber}</p>
              </div>
            </div>
            <div className="py-3 text-sm">
              <p className="text-[10px] uppercase">{t('labelTo')}</p>
              <p className="text-base font-bold">{s.recipient.name}</p>
              {s.recipient.addressLine1 && <p>{s.recipient.addressLine1}</p>}
              <p className="font-semibold">
                {[s.recipient.postalCode, s.recipient.city].filter(Boolean).join(' ')} —{' '}
                {s.recipient.countryCode}
              </p>
            </div>
            <p className="border-t-2 border-black pt-2 text-xs">
              {s.weightGrams ? `${(s.weightGrams / 1000).toFixed(2)} kg` : ''}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
