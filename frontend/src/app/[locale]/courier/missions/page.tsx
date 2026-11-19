'use client';

import { useTranslations } from 'next-intl';
import { EmptyState, ErrorState, LoadingRows } from '@/components/app/states';
import { MissionCard } from '@/components/courier/MissionCard';
import { useMissions } from '@/hooks/logistics/queries';

export default function CourierMissionsPage() {
  const t = useTranslations('app.courier');
  const missions = useMissions();
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">{t('missionsTitle')}</h1>
      {missions.isLoading && <LoadingRows rows={4} />}
      {missions.isError && <ErrorState error={missions.error} onRetry={() => missions.refetch()} />}
      {missions.data?.length === 0 && (
        <EmptyState
          className="rounded-xl border bg-card"
          title={t('noMissions')}
          description={t('noMissionsHint')}
        />
      )}
      {missions.data?.map(m => (
        <MissionCard key={m.id} mission={m} />
      ))}
    </div>
  );
}
