'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowDown, ArrowLeft, ArrowUp, Plus, Route, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ErrorState, LoadingRows } from '@/components/app/states';
import { ShipmentStatusBadge, TourStatusBadge } from '@/components/shipments/StatusBadge';
import { MapView } from '@/components/map/MapView';
import { FormError } from '@/components/auth/AuthCard';
import { ProgressBar } from '@/components/app/ProgressBar';
import { lk, useInvalidatingMutation, useShipments, useTour } from '@/hooks/logistics/queries';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { useAuthStore } from '@/stores/auth.store';
import { can, Perm } from '@/lib/logistics/access';
import { apiError, formatDate, formatDateTime } from '@/lib/logistics/format';
import { toastService } from '@/lib/toast/toastService';

const OPEN = ['PLANNED', 'READY', 'IN_PROGRESS', 'PAUSED'];

export default function TourDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations('app.tours');
  const tst = useTranslations('app.stopStatus');
  const locale = useLocale();
  const { user } = useAuthStore();
  const tour = useTour(id);
  const [adding, setAdding] = useState(false);
  const [showTrace, setShowTrace] = useState(false);
  const trace = useQuery({
    queryKey: ['trace', id],
    queryFn: () => logisticsApi.tourTrace(id),
    enabled: showTrace,
    meta: { silent: true },
  });
  const invalidate = [lk.tour(id), ['tours'], ['shipments']] as const;
  const remove = useInvalidatingMutation(
    (shipmentId: string) => logisticsApi.removeTourStop(id, shipmentId),
    invalidate
  );
  const reorder = useInvalidatingMutation(
    (ids: string[]) => logisticsApi.reorderTour(id, ids),
    invalidate
  );
  const ready = useInvalidatingMutation(() => logisticsApi.readyTour(id), invalidate);
  const cancel = useInvalidatingMutation(() => logisticsApi.cancelTour(id), invalidate);

  if (tour.isLoading) return <LoadingRows rows={6} />;
  if (tour.isError || !tour.data)
    return <ErrorState error={tour.error} onRetry={() => tour.refetch()} />;
  const d = tour.data;
  const manage = can(user, Perm.TOURS_MANAGE) && OPEN.includes(d.status);
  const stops = d.stops.filter(s => s.status !== 'REMOVED');
  const pending = stops.filter(s => s.status === 'PENDING');

  const move = (index: number, delta: number) => {
    const ids = pending.map(s => s.shipmentId);
    const [x] = ids.splice(index, 1);
    ids.splice(index + delta, 0, x);
    reorder.mutate(ids);
  };

  return (
    <div className="space-y-6">
      <Link
        href="/dashboard/tours"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> {t('back')}
      </Link>
      <div className="flex flex-col gap-4 rounded-lg border bg-card p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <h1 className="font-code text-xl font-semibold">{d.code}</h1>
            <TourStatusBadge status={d.status} />
          </div>
          <p className="text-sm text-muted-foreground">
            {d.courier.displayName} · {formatDate(d.plannedDate, locale, 'UTC')}
            {d.agency && ` · ${d.agency.code}`}
          </p>
          {d.startedAt && (
            <p className="text-xs text-muted-foreground">
              {t('startedAt', { date: formatDateTime(d.startedAt, locale) })}
              {d.endedAt && ` · ${t('endedAt', { date: formatDateTime(d.endedAt, locale) })}`}
            </p>
          )}
          <ProgressBar {...d.progress} />
        </div>
        <div className="flex flex-wrap gap-2">
          {manage && (
            <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
              <Plus /> {t('addShipments')}
            </Button>
          )}
          {manage && d.status === 'PLANNED' && (
            <Button size="sm" onClick={() => ready.mutate(undefined)} disabled={ready.isPending}>
              {t('markReady')}
            </Button>
          )}
          {can(user, Perm.LOCATIONS_HISTORY) && d.startedAt && (
            <Button variant="outline" size="sm" onClick={() => setShowTrace(v => !v)}>
              <Route /> {showTrace ? t('hideTrace') : t('showTrace')}
            </Button>
          )}
          {manage && d.status !== 'IN_PROGRESS' && (
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive"
              disabled={cancel.isPending}
              onClick={() => {
                if (window.confirm(t('cancelConfirm'))) cancel.mutate(undefined);
              }}
            >
              {t('cancel')}
            </Button>
          )}
        </div>
      </div>

      {showTrace && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t('trace')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-xs text-muted-foreground">{t('traceAudited')}</p>
            {trace.isLoading && <LoadingRows rows={2} />}
            {trace.isError && <ErrorState error={trace.error} />}
            {trace.data && (
              <MapView
                className="h-96"
                markers={stops
                  .filter(
                    s =>
                      s.shipment.recipient.latitude != null &&
                      s.shipment.recipient.longitude != null
                  )
                  .map(s => ({
                    id: s.id,
                    latitude: s.shipment.recipient.latitude!,
                    longitude: s.shipment.recipient.longitude!,
                    label: `${s.sequence}. ${s.shipment.recipient.name}`,
                    tone: s.status === 'DELIVERED' ? 'done' : 'stop',
                  }))}
                path={trace.data.points.map(p => [p.latitude, p.longitude] as [number, number])}
                emptyMessage={t('noTrace')}
              />
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">{t('stops', { count: stops.length })}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {stops.length === 0 && (
            <p className="p-6 text-center text-sm text-muted-foreground">{t('noStops')}</p>
          )}
          <ol className="divide-y">
            {stops.map(s => {
              const pendingIndex = pending.findIndex(p => p.id === s.id);
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className="w-6 text-center font-code text-sm text-muted-foreground">
                    {s.sequence}
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/dashboard/shipments/${s.shipment.id}`}
                      className="font-code text-sm font-medium hover:underline"
                    >
                      {s.shipment.trackingNumber}
                    </Link>
                    <p className="truncate text-sm text-muted-foreground">
                      {s.shipment.recipient.name} · {s.shipment.recipient.addressLine1},{' '}
                      {s.shipment.recipient.city}
                    </p>
                  </div>
                  <ShipmentStatusBadge status={s.shipment.status} />
                  <span className="text-xs text-muted-foreground">{tst(s.status)}</span>
                  {manage && s.status === 'PENDING' && (
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t('moveUp')}
                        disabled={pendingIndex === 0 || reorder.isPending}
                        onClick={() => move(pendingIndex, -1)}
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t('moveDown')}
                        disabled={pendingIndex === pending.length - 1 || reorder.isPending}
                        onClick={() => move(pendingIndex, 1)}
                      >
                        <ArrowDown />
                      </Button>
                      {s.shipment.status !== 'OUT_FOR_DELIVERY' && (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={t('removeStop')}
                          disabled={remove.isPending}
                          onClick={() => {
                            if (window.confirm(t('removeConfirm'))) remove.mutate(s.shipment.id);
                          }}
                        >
                          <Trash2 />
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          <p className="border-t px-4 py-2 text-xs text-muted-foreground">{t('orderingNote')}</p>
        </CardContent>
      </Card>
      {adding && <AddShipmentsDialog tourId={id} onClose={() => setAdding(false)} />}
    </div>
  );
}

/** Pick shipments ready to be dispatched (at a hub / picked up / back after an attempt). */
function AddShipmentsDialog({ tourId, onClose }: { tourId: string; onClose: () => void }) {
  const t = useTranslations('app.tours');
  const tc = useTranslations('app.common');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const candidates = useShipments({
    status: [
      'AT_DESTINATION_HUB',
      'AT_ORIGIN_HUB',
      'PICKED_UP',
      'CREATED',
      'DELIVERY_ATTEMPTED',
      'DELIVERY_FAILED',
    ],
    search: search || undefined,
    limit: 50,
  });
  const add = useInvalidatingMutation(
    () => logisticsApi.addTourStops(tourId, selected),
    [lk.tour(tourId), ['tours'], ['shipments']],
    {
      silent: true,
    }
  );
  const toggle = (id: string) =>
    setSelected(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id]));
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent title={t('addShipments')} description={t('addHint')} closeLabel={tc('close')}>
        <div className="space-y-3">
          <Input
            type="search"
            placeholder={tc('search')}
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <div className="max-h-80 divide-y overflow-y-auto rounded-md border">
            {candidates.isLoading && <LoadingRows rows={3} />}
            {candidates.data?.data.length === 0 && (
              <p className="p-4 text-center text-sm text-muted-foreground">{t('noCandidates')}</p>
            )}
            {candidates.data?.data.map(s => (
              <label
                key={s.id}
                className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted"
              >
                <input
                  type="checkbox"
                  checked={selected.includes(s.id)}
                  onChange={() => toggle(s.id)}
                  className="h-4 w-4"
                />
                <div className="min-w-0 flex-1">
                  <p className="font-code text-sm">{s.trackingNumber}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {s.recipient.name} · {s.recipient.city}
                  </p>
                </div>
                <ShipmentStatusBadge status={s.status} />
              </label>
            ))}
          </div>
          <FormError message={add.error ? apiError(add.error).message : null} />
          <Button
            className="w-full"
            disabled={selected.length === 0 || add.isPending}
            onClick={() =>
              add.mutate(undefined, {
                onSuccess: () => {
                  toastService.success(t('added', { count: selected.length }));
                  onClose();
                },
              })
            }
          >
            {t('addSelected', { count: selected.length })}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
