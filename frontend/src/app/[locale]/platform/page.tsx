'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { ErrorState, LoadingRows, PageHeader, Stat } from '@/components/app/states';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { formatNumber } from '@/lib/logistics/format';

export default function PlatformHomePage() {
  const t = useTranslations('app.platform');
  const locale = useLocale();
  const stats = useQuery({
    queryKey: ['platform', 'stats'],
    queryFn: logisticsApi.platformStats,
    meta: { silent: true },
  });
  const n = (v: number) => formatNumber(v, locale);
  return (
    <div className="space-y-6">
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={
          <Button asChild>
            <Link href="/platform/organizations">{t('manageOrganizations')}</Link>
          </Button>
        }
      />
      {stats.isLoading && <LoadingRows rows={2} />}
      {stats.isError && <ErrorState error={stats.error} onRetry={() => stats.refetch()} />}
      {stats.data && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Stat label={t('organizations')} value={n(stats.data.organizations)} />
          <Stat label={t('activeOrganizations')} value={n(stats.data.activeOrganizations)} />
          <Stat label={t('users')} value={n(stats.data.users)} />
          <Stat label={t('shipments')} value={n(stats.data.shipments)} />
          <Stat label={t('delivered')} value={n(stats.data.delivered)} />
          <Stat label={t('activeTours')} value={n(stats.data.activeTours)} />
        </div>
      )}
      <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
        {t('dataBoundary')}
      </p>
    </div>
  );
}
