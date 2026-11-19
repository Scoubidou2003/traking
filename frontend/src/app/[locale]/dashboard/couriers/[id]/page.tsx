'use client';

import { use } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { ErrorState, LoadingRows, Stat } from '@/components/app/states';
import { TourStatusBadge } from '@/components/shipments/StatusBadge';
import { lk, useCourier, useInvalidatingMutation } from '@/hooks/logistics/queries';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { useAuthStore } from '@/stores/auth.store';
import { can, Perm } from '@/lib/logistics/access';
import { formatDate, formatDateTime } from '@/lib/logistics/format';

export default function CourierDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations('app.couriers');
  const locale = useLocale();
  const { user } = useAuthStore();
  const courier = useCourier(id);
  const toggle = useInvalidatingMutation(
    (isActive: boolean) => logisticsApi.updateCourier(id, { isActive }),
    [lk.courier(id), lk.couriers]
  );

  if (courier.isLoading) return <LoadingRows rows={5} />;
  if (courier.isError || !courier.data)
    return <ErrorState error={courier.error} onRetry={() => courier.refetch()} />;
  const c = courier.data;

  return (
    <div className="space-y-6">
      <Link
        href="/dashboard/couriers"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> {t('back')}
      </Link>
      <div className="flex flex-col gap-3 rounded-lg border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold">{c.displayName}</h1>
          <p className="text-sm text-muted-foreground">
            {c.user.email}
            {c.phone && ` · ${c.phone}`}
            {c.vehicleType && ` · ${c.vehicleType}`}
            {c.agency && ` · ${c.agency.code}`}
          </p>
          <p className="text-xs text-muted-foreground">
            {t('lastLogin')}: {formatDateTime(c.user.lastLoginAt, locale)}
          </p>
        </div>
        {can(user, Perm.COURIERS_MANAGE) && (
          <Button
            variant={c.isActive ? 'outline' : 'default'}
            disabled={toggle.isPending}
            onClick={() => {
              if (!c.isActive || window.confirm(t('deactivateConfirm'))) toggle.mutate(!c.isActive);
            }}
          >
            {c.isActive ? t('deactivate') : t('reactivate')}
          </Button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <Stat label={t('deliveredTotal')} value={c.stats.delivered} tone="success" />
        <Stat label={t('failedTotal')} value={c.stats.failedOrAttempted} />
      </div>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">{t('recentTours')}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {c.tours.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">{t('noTours')}</p>
          ) : (
            <Table>
              <THead>
                <tr>
                  <TH>{t('tour')}</TH>
                  <TH>{t('state')}</TH>
                  <TH>{t('date')}</TH>
                </tr>
              </THead>
              <TBody>
                {c.tours.map(tour => (
                  <TR key={tour.id}>
                    <TD>
                      <Link
                        href={`/dashboard/tours/${tour.id}`}
                        className="font-code hover:underline"
                      >
                        {tour.code}
                      </Link>
                    </TD>
                    <TD>
                      <TourStatusBadge status={tour.status} />
                    </TD>
                    <TD>{formatDate(tour.plannedDate, locale, 'UTC')}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
