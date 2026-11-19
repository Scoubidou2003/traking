'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowLeft, CheckCircle2, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ErrorState, LoadingRows } from '@/components/app/states';
import { MissionCard } from '@/components/courier/MissionCard';
import { FormError } from '@/components/auth/AuthCard';
import { useQueryClient } from '@tanstack/react-query';
import { useMission } from '@/hooks/logistics/queries';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { apiError, formatDateTime, newIdempotencyKey } from '@/lib/logistics/format';

export default function CourierMissionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations('app.courier');
  const ts = useTranslations('app.status');
  const locale = useLocale();
  const mission = useMission(id);

  if (mission.isLoading) return <LoadingRows rows={4} />;
  if (mission.isError || !mission.data)
    return <ErrorState error={mission.error} onRetry={() => mission.refetch()} />;
  const m = mission.data;
  const canDeliver = m.status === 'OUT_FOR_DELIVERY';

  return (
    <div className="space-y-4">
      <Link
        href="/courier/missions"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> {t('missionsTitle')}
      </Link>
      <MissionCard mission={m} />
      {m.weightGrams && (
        <p className="text-sm text-muted-foreground">
          {t('weight')}: {(m.weightGrams / 1000).toLocaleString(locale)} kg
          {m.description && ` · ${m.description}`}
        </p>
      )}

      {canDeliver ? (
        <div className="grid gap-2">
          <Button asChild size="lg" className="h-14 text-base">
            <Link href={`/courier/delivery-proof?shipment=${m.id}`}>
              <CheckCircle2 /> {t('deliver')}
            </Link>
          </Button>
          <Button asChild variant="outline" size="lg" className="h-12">
            <Link href={`/courier/delivery-proof?shipment=${m.id}&outcome=ATTEMPTED`}>
              <TriangleAlert /> {t('reportProblem')}
            </Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-2 rounded-xl border bg-card p-4 text-sm text-muted-foreground">
          <p>
            {m.status === 'ASSIGNED_TO_COURIER'
              ? t('notLoadedYet')
              : m.status === 'DELIVERY_ATTEMPTED'
                ? t('attemptedHint')
                : t('notDeliverable', { status: ts(m.status) })}
          </p>
          {(m.status === 'ASSIGNED_TO_COURIER' || m.status === 'DELIVERY_ATTEMPTED') && (
            <LoadButton
              trackingNumber={m.trackingNumber}
              retry={m.status === 'DELIVERY_ATTEMPTED'}
            />
          )}
        </div>
      )}

      {m.events && m.events.length > 0 && (
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-2 text-sm font-semibold">{t('history')}</h2>
          <ol className="space-y-1 text-sm">
            {[...m.events].reverse().map(e => (
              <li key={e.id} className="flex justify-between gap-2">
                <span>{e.toStatus ? ts(e.toStatus) : '—'}</span>
                <span className="text-muted-foreground">
                  {formatDateTime(e.occurredAt, locale)}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

/** Same as scanning the parcel with the LOAD context, for when the label is already in hand. */
function LoadButton({ trackingNumber, retry }: { trackingNumber: string; retry: boolean }) {
  const t = useTranslations('app.courier');
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key] = useState(newIdempotencyKey);
  return (
    <>
      <Button
        className="w-full"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await logisticsApi.scan({ code: trackingNumber, context: 'LOAD', idempotencyKey: key });
            await qc.invalidateQueries({ queryKey: ['courier'] });
          } catch (err) {
            const info = apiError(err);
            setError(info.code === 'TOUR_NOT_STARTED' ? t('startTourFirst') : info.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {retry ? t('retryDelivery') : t('loadParcel')}
      </Button>
      <FormError message={error} />
    </>
  );
}
