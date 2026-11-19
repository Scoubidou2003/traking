'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { Info, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/form-controls';
import { ErrorState, LoadingRows, PageHeader, Stat } from '@/components/app/states';
import { VolumeChart } from '@/components/app/VolumeChart';
import { ShipmentStatusBadge } from '@/components/shipments/StatusBadge';
import { useDashboard, useVolume } from '@/hooks/logistics/queries';
import { useAuthStore } from '@/stores/auth.store';
import { can, Perm } from '@/lib/logistics/access';
import { formatNumber, formatPercent } from '@/lib/logistics/format';
import { SHIPMENT_STATUSES } from '@/types/logistics';

const PERIODS = [7, 30, 90] as const;

export default function DashboardPage() {
  const t = useTranslations('app.dashboard');
  const locale = useLocale();
  const { user } = useAuthStore();
  const [days, setDays] = useState<number>(30);
  const summary = useDashboard(days);
  const volume = useVolume(days);
  const n = (v: number) => formatNumber(v, locale);

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={
          <>
            <Select
              aria-label={t('period')}
              value={days}
              onChange={e => setDays(Number(e.target.value))}
              className="w-48"
            >
              {PERIODS.map(p => (
                <option key={p} value={p}>
                  {t('lastDays', { days: p })}
                </option>
              ))}
            </Select>
            {can(user, Perm.SHIPMENTS_CREATE) && (
              <Button asChild>
                <Link href="/dashboard/shipments/new">
                  <Plus /> {t('newShipment')}
                </Link>
              </Button>
            )}
          </>
        }
      />

      {summary.isLoading && <LoadingRows rows={3} />}
      {summary.isError && <ErrorState error={summary.error} onRetry={() => summary.refetch()} />}

      {summary.data && (
        <>
          <section aria-labelledby="now" className="space-y-3">
            <h2 id="now" className="text-sm font-semibold text-muted-foreground">
              {t('rightNow')}
            </h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <Stat label={t('awaitingPickup')} value={n(summary.data.totals.awaitingPickup)} />
              <Stat label={t('inTransit')} value={n(summary.data.totals.inTransit)} />
              <Stat label={t('withCouriers')} value={n(summary.data.totals.withCouriers)} />
              <Stat
                label={t('exceptions')}
                value={n(summary.data.totals.exceptions)}
                tone={summary.data.totals.exceptions > 0 ? 'warning' : undefined}
              />
              <Stat
                label={t('late')}
                value={n(summary.data.totals.late)}
                hint={t('lateHint')}
                tone={summary.data.totals.late > 0 ? 'danger' : undefined}
              />
              <Stat
                label={t('activeCouriers')}
                value={n(summary.data.live.activeCouriers)}
                hint={t('toursInProgress', { count: summary.data.live.toursInProgress })}
              />
            </div>
          </section>

          <section aria-labelledby="period" className="space-y-3">
            <h2 id="period" className="text-sm font-semibold text-muted-foreground">
              {t('periodTitle', { days })}
            </h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <Stat label={t('created')} value={n(summary.data.periodStats.created)} />
              <Stat
                label={t('delivered')}
                value={n(summary.data.periodStats.delivered)}
                tone="success"
              />
              <Stat label={t('failed')} value={n(summary.data.periodStats.failedShipments)} />
              <Stat label={t('attempts')} value={n(summary.data.periodStats.deliveryAttempts)} />
              <Stat label={t('returned')} value={n(summary.data.periodStats.returned)} />
              <Stat
                label={t('successRate')}
                value={formatPercent(summary.data.periodStats.successRate, locale)}
                hint={
                  summary.data.periodStats.avgPickupToDeliveryHours !== null
                    ? t('avgHours', {
                        hours: summary.data.periodStats.avgPickupToDeliveryHours.toFixed(1),
                      })
                    : undefined
                }
              />
            </div>
          </section>

          <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{t('volumeTitle')}</CardTitle>
              </CardHeader>
              <CardContent>
                {volume.data ? (
                  <VolumeChart data={volume.data} days={days} />
                ) : volume.isError ? (
                  <ErrorState error={volume.error} onRetry={() => volume.refetch()} />
                ) : (
                  <LoadingRows rows={3} />
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{t('byStatus')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {SHIPMENT_STATUSES.filter(s => summary.data.totals.byStatus[s]).map(s => (
                  <Link
                    key={s}
                    href={`/dashboard/shipments?status=${s}`}
                    className="flex items-center justify-between rounded-md px-2 py-1 hover:bg-muted"
                  >
                    <ShipmentStatusBadge status={s} />
                    <span className="tabular-nums text-sm">
                      {n(summary.data.totals.byStatus[s] ?? 0)}
                    </span>
                  </Link>
                ))}
                {summary.data.totals.all === 0 && (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    {t('noShipments')}
                  </p>
                )}
              </CardContent>
            </Card>
          </div>

          <details className="rounded-lg border bg-card p-4 text-sm">
            <summary className="flex cursor-pointer items-center gap-2 font-medium">
              <Info className="h-4 w-4" /> {t('definitions')}
            </summary>
            <dl className="mt-3 grid gap-2 sm:grid-cols-2">
              {Object.keys(summary.data.definitions).map(k => (
                <div key={k}>
                  <dt className="font-medium">{t(`def.${k}.label`)}</dt>
                  <dd className="text-muted-foreground">{t(`def.${k}.text`)}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">
              {t('timezoneNote', { tz: summary.data.period.timezone })}
            </p>
          </details>
        </>
      )}
    </div>
  );
}
