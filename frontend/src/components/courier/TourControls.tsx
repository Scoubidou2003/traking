'use client';

import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { MapPin, Pause, Play, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { TourStatusBadge } from '@/components/shipments/StatusBadge';
import { FormError } from '@/components/auth/AuthCard';
import { useCourierApp } from '@/providers/CourierProvider';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { apiError, formatDate, formatRelative } from '@/lib/logistics/format';
import type { CourierTour } from '@/types/logistics';

/**
 * Start / pause / resume / finish a tour, with the location explanation shown
 * BEFORE the browser permission prompt, and the live sharing state after.
 */
export function TourControls({ tour }: { tour: CourierTour }) {
  const t = useTranslations('app.courier');
  const locale = useLocale();
  const qc = useQueryClient();
  const { tracker, tracking, online } = useCourierApp();
  const [explain, setExplain] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Clock for the "last position x s ago" label, refreshed every 15 s.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);
  const done = tour.stops.filter(s => s.status !== 'PENDING' && s.status !== 'REMOVED').length;
  const total = tour.stops.filter(s => s.status !== 'REMOVED').length;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: ['courier'] });
    } catch (err) {
      const info = apiError(err);
      setError(
        info.isNetwork
          ? t('needsNetwork')
          : info.code === 'TOUR_HAS_PENDING_STOPS'
            ? t('pendingStops')
            : info.message
      );
    } finally {
      setBusy(false);
    }
  };

  // The permission prompt is triggered by this tap, after the explanation.
  const start = () =>
    run(async () => {
      if (tour.status === 'PAUSED') await logisticsApi.resumeTour(tour.id);
      else await logisticsApi.startTour(tour.id);
      tracker.start(tour.id);
      setExplain(false);
    });

  const pause = () =>
    run(async () => {
      await logisticsApi.pauseTour(tour.id);
      await tracker.stop();
    });

  const complete = () =>
    run(async () => {
      await logisticsApi.completeTour(tour.id);
      await tracker.stop();
    });

  const stopSharing = () =>
    run(async () => {
      await tracker.stop();
      await logisticsApi.stopSharing(tour.id);
    });

  const resumeSharing = () =>
    run(async () => {
      await logisticsApi.startSharing(tour.id);
      tracker.start(tour.id);
    });

  return (
    <div className="space-y-4 rounded-xl border bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-code text-sm text-muted-foreground">{tour.code}</p>
          <p className="text-lg font-semibold">
            {t('tourOf', { date: formatDate(tour.plannedDate, locale, 'UTC') })}
          </p>
          <p className="text-sm text-muted-foreground">{t('stopsDone', { done, total })}</p>
        </div>
        <TourStatusBadge status={tour.status} />
      </div>
      {tour.notes && <p className="rounded-md bg-muted p-2 text-sm">{tour.notes}</p>}

      {tour.status === 'IN_PROGRESS' && (
        <div className="rounded-lg border p-3 text-sm">
          {tracking.status === 'active' ? (
            <p className="flex items-center gap-2 font-medium text-success">
              <MapPin className="h-4 w-4" /> {t('sharingActive')}
            </p>
          ) : tracking.status === 'requesting' ? (
            <p className="text-muted-foreground">{t('waitingGps')}</p>
          ) : tracking.status === 'denied' ? (
            <p className="text-destructive">{t('permissionDenied')}</p>
          ) : tracking.status === 'unavailable' ? (
            <p className="text-warning">{t('gpsUnavailable')}</p>
          ) : (
            <p className="text-muted-foreground">{t('sharingOff')}</p>
          )}
          {tracking.lastFixAt && (
            <p className="mt-1 text-xs text-muted-foreground">
              {t('lastFix', {
                ago: formatRelative(Math.max(0, now - tracking.lastFixAt) / 1000, locale),
              })}
              {tracking.accuracyM != null && ` · ± ${Math.round(tracking.accuracyM)} m`}
              {tracking.accuracyM != null && tracking.accuracyM > 100 && ` · ${t('lowAccuracy')}`}
              {tracking.pending > 0 && ` · ${t('pointsPending', { count: tracking.pending })}`}
            </p>
          )}
          {tracking.backgrounded && (
            <p className="mt-1 text-xs text-warning">{t('backgroundWarning')}</p>
          )}
          <div className="mt-2">
            {tracking.status === 'active' || tracking.status === 'requesting' ? (
              <Button variant="ghost" size="sm" onClick={stopSharing} disabled={busy}>
                {t('stopSharing')}
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={resumeSharing}
                disabled={busy || !online}
              >
                {t('shareAgain')}
              </Button>
            )}
          </div>
        </div>
      )}

      <FormError message={error} />

      <div className="grid gap-2">
        {(tour.status === 'PLANNED' || tour.status === 'READY' || tour.status === 'PAUSED') && (
          <Button
            size="lg"
            className="h-14 text-base"
            onClick={() => setExplain(true)}
            disabled={busy || !online}
          >
            <Play /> {tour.status === 'PAUSED' ? t('resumeTour') : t('startTour')}
          </Button>
        )}
        {tour.status === 'IN_PROGRESS' && (
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              size="lg"
              className="h-14"
              onClick={pause}
              disabled={busy || !online}
            >
              <Pause /> {t('pauseTour')}
            </Button>
            <Button
              size="lg"
              className="h-14"
              onClick={() => window.confirm(t('finishConfirm')) && complete()}
              disabled={busy || !online}
            >
              <Square /> {t('finish')}
            </Button>
          </div>
        )}
        {tour.status === 'PAUSED' && (
          <Button
            variant="outline"
            onClick={() => window.confirm(t('finishConfirm')) && complete()}
            disabled={busy || !online}
          >
            {t('finishTour')}
          </Button>
        )}
      </div>

      <Dialog open={explain} onOpenChange={setExplain}>
        <DialogContent title={tour.status === 'PAUSED' ? t('resumeTour') : t('startTour')}>
          <div className="space-y-3 text-sm">
            <p>{t('gpsExplainTitle')}</p>
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              <li>{t('gpsExplain1')}</li>
              <li>{t('gpsExplain2')}</li>
              <li>{t('gpsExplain3')}</li>
              <li>{t('gpsExplain4')}</li>
            </ul>
            <Button size="lg" className="h-12 w-full" onClick={start} disabled={busy}>
              {t('startAndShare')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
