'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  CheckCircle2,
  GripVertical,
  Link2,
  Loader2,
  MapPinOff,
  Play,
  Send,
  Sparkles,
  Square,
  TriangleAlert,
  X,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/form-controls';
import { Badge } from '@/components/ui/badge';
import type { DispatchCourier, DispatchParcel, RoadRoute } from '@/types/logistics';
import { cn } from '@/lib/utils';

export const DRAG_MIME = 'application/x-hexatrace-parcels';
const STOP_MIME = 'application/x-hexatrace-stop';

function fmtDistance(m: number) {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}
function fmtDuration(s: number) {
  const m = Math.max(1, Math.round(s / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

/** Beyond this distance from the other stops, a stop is flagged (likely a mistake). */
const FAR_KM = 50;

/** Stops far from the tour's centre (median of the stops), with their distance in km. */
function farStops(parcels: DispatchParcel[]) {
  const pts = parcels.filter(p => p.recipient.latitude != null && p.recipient.longitude != null);
  const far = new Map<string, number>();
  if (pts.length < 3) return far;
  const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const lat = median(pts.map(p => p.recipient.latitude!));
  const lng = median(pts.map(p => p.recipient.longitude!));
  for (const p of pts) {
    const dy = (p.recipient.latitude! - lat) * 111.32;
    const dx = (p.recipient.longitude! - lng) * 111.32 * Math.cos((lat * Math.PI) / 180);
    const km = Math.round(Math.hypot(dx, dy));
    if (km > FAR_KM) far.set(p.id, km);
  }
  return far;
}

/**
 * A courier on the dispatch board: drop parcels on it, reorder its stops by
 * dragging, optimize, send the tour to the courier's phone or (demo) drive it.
 */
export function CourierCard({
  courier,
  color,
  route,
  routeLoading,
  selectedCount,
  simulatorEnabled,
  busy,
  highlighted,
  onAssign,
  onUnassign,
  onReorder,
  onOptimize,
  onSend,
  onDemo,
  onStopDemo,
  onCopyLink,
  onFocusStop,
  onPlace,
  onFocusTour,
}: {
  courier: DispatchCourier;
  color: string;
  route: RoadRoute | undefined;
  routeLoading: boolean;
  selectedCount: number;
  simulatorEnabled: boolean;
  busy: string | null;
  highlighted: string | null;
  onAssign: (shipmentIds: string[] | null) => void;
  onUnassign: (shipmentId: string) => void;
  onReorder: (pendingShipmentIds: string[]) => void;
  onOptimize: () => void;
  onSend: () => void;
  onDemo: (speedKmh: number) => void;
  onStopDemo: () => void;
  onCopyLink: (trackingNumber: string) => void;
  onFocusStop: (shipmentId: string) => void;
  onPlace: (shipmentId: string, name: string) => void;
  onFocusTour: () => void;
}) {
  const t = useTranslations('app.dispatch');
  const [over, setOver] = useState(false);
  const [dragStop, setDragStop] = useState<string | null>(null);
  const [speed, setSpeed] = useState(40);
  const tour = courier.tour;
  const stops = tour?.stops ?? [];
  const pending = stops.filter(s => s.status === 'PENDING');
  const arrived = new Set(tour?.arrivedShipmentIds ?? []);
  const located = pending.filter(s => s.shipment.recipient.latitude != null);
  const far = farStops(stops.map(s => s.shipment));

  const state = !tour
    ? { label: t('state.free'), tone: 'neutral' as const }
    : tour.status === 'IN_PROGRESS'
      ? { label: t('state.onRoad'), tone: 'success' as const }
      : tour.status === 'PAUSED'
        ? { label: t('state.paused'), tone: 'warning' as const }
        : tour.status === 'READY'
          ? { label: t('state.sent'), tone: 'info' as const }
          : { label: t('state.planned'), tone: 'neutral' as const };

  const moveStop = (dragged: string, before: string | null) => {
    const ids = pending.map(s => s.shipment.id).filter(id => id !== dragged);
    const at = before ? ids.indexOf(before) : ids.length;
    ids.splice(at < 0 ? ids.length : at, 0, dragged);
    if (ids.join() !== pending.map(s => s.shipment.id).join()) onReorder(ids);
  };

  return (
    <section
      onDragOver={e => {
        if (e.dataTransfer.types.includes(DRAG_MIME)) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={e => {
        const raw = e.dataTransfer.getData(DRAG_MIME);
        setOver(false);
        if (raw) {
          e.preventDefault();
          onAssign(JSON.parse(raw) as string[]);
        }
      }}
      className={cn(
        'rounded-xl border bg-card p-3 transition',
        over && 'ring-2 ring-brand ring-offset-2'
      )}
      style={{ borderLeft: `5px solid ${color}` }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <button
            type="button"
            onClick={onFocusTour}
            className="block max-w-full truncate text-left font-semibold hover:underline"
            title={t('focusTour')}
          >
            {courier.displayName}
          </button>
          <p className="text-xs text-muted-foreground">
            {tour ? (
              <>
                {t('stopsCount', { count: stops.length })}
                {route && route.distanceM > 0 && (
                  <>
                    {' · '}
                    {fmtDistance(route.distanceM)} · {fmtDuration(route.durationS)}
                  </>
                )}
                {routeLoading && <Loader2 className="ml-1 inline h-3 w-3 animate-spin" />}
              </>
            ) : (
              t('dropHere')
            )}
          </p>
        </div>
        <Badge tone={state.tone} dot={state.tone === 'success'}>
          {state.label}
        </Badge>
      </div>

      {selectedCount > 0 && (
        <Button
          size="sm"
          className="mt-2 w-full"
          onClick={() => onAssign(null)}
          disabled={busy !== null}
        >
          {t('giveSelected', { count: selectedCount })}
        </Button>
      )}

      {stops.length > 0 && (
        <ol className="mt-2 space-y-1">
          {stops.map((s, i) => {
            const isPending = s.status === 'PENDING';
            const id = s.shipment.id;
            const noPos = s.shipment.recipient.latitude == null;
            return (
              <li
                key={id}
                draggable={isPending}
                onDragStart={e => {
                  e.dataTransfer.setData(STOP_MIME, id);
                  e.dataTransfer.effectAllowed = 'move';
                  setDragStop(id);
                }}
                onDragEnd={() => setDragStop(null)}
                onDragOver={e => {
                  if (dragStop && isPending) e.preventDefault();
                }}
                onDrop={e => {
                  const dragged = e.dataTransfer.getData(STOP_MIME);
                  if (dragged && isPending) {
                    e.preventDefault();
                    e.stopPropagation();
                    moveStop(dragged, id);
                  }
                }}
                className={cn(
                  'group flex items-center gap-2 rounded-lg px-1.5 py-1 text-sm',
                  highlighted === id ? 'bg-accent' : 'hover:bg-muted/60',
                  dragStop === id && 'opacity-40'
                )}
              >
                {isPending ? (
                  <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-muted-foreground" />
                ) : (
                  <span className="w-4" />
                )}
                <span
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white"
                  style={{
                    background:
                      s.status === 'DELIVERED'
                        ? '#2f8a57'
                        : s.status === 'FAILED'
                          ? '#dc2626'
                          : arrived.has(id)
                            ? '#f59e0b'
                            : color,
                  }}
                >
                  {i + 1}
                </span>
                <button
                  type="button"
                  onClick={() => onFocusStop(id)}
                  className="min-w-0 flex-1 truncate text-left"
                  title={`${s.shipment.recipient.name} · ${s.shipment.recipient.addressLine1}, ${s.shipment.recipient.city}`}
                >
                  {s.shipment.recipient.name}
                  <span className="text-muted-foreground"> · {s.shipment.recipient.city}</span>
                </button>
                {noPos && isPending && (
                  <button
                    type="button"
                    onClick={() => onPlace(id, s.shipment.recipient.name)}
                    className="inline-flex items-center gap-1 rounded-md bg-warning/15 px-1.5 py-0.5 text-[11px] font-medium text-warning hover:bg-warning/25"
                    title={t('noPosition')}
                  >
                    <MapPinOff className="h-3 w-3" /> {t('placeOnMap')}
                  </button>
                )}
                {far.has(id) && (
                  <span title={t('farStop', { km: far.get(id)! })}>
                    <TriangleAlert
                      className="h-3.5 w-3.5 text-warning"
                      aria-label={t('farStop', { km: far.get(id)! })}
                    />
                  </span>
                )}
                {s.status === 'DELIVERED' && <CheckCircle2 className="h-4 w-4 text-success" />}
                {s.status === 'FAILED' && <XCircle className="h-4 w-4 text-destructive" />}
                <button
                  type="button"
                  onClick={() => onCopyLink(s.shipment.trackingNumber)}
                  className="rounded p-0.5 text-muted-foreground opacity-0 hover:text-brand group-hover:opacity-100 focus:opacity-100"
                  aria-label={t('copyLink')}
                  title={t('copyLink')}
                >
                  <Link2 className="h-3.5 w-3.5" />
                </button>
                {isPending && s.shipment.status !== 'OUT_FOR_DELIVERY' && (
                  <button
                    type="button"
                    onClick={() => onUnassign(id)}
                    className="rounded p-0.5 text-muted-foreground opacity-0 hover:text-destructive group-hover:opacity-100 focus:opacity-100"
                    aria-label={t('takeBack')}
                    title={t('takeBack')}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            );
          })}
          {dragStop && (
            <li
              onDragOver={e => e.preventDefault()}
              onDrop={e => {
                const dragged = e.dataTransfer.getData(STOP_MIME);
                if (dragged) {
                  e.preventDefault();
                  e.stopPropagation();
                  moveStop(dragged, null);
                }
              }}
              className="rounded-lg border border-dashed px-2 py-1 text-center text-xs text-muted-foreground"
            >
              {t('dropLast')}
            </li>
          )}
        </ol>
      )}

      {tour && pending.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {located.length >= 2 && (
            <Button
              size="sm"
              variant="outline"
              onClick={onOptimize}
              disabled={busy !== null}
              title={t('optimizeHint')}
            >
              {busy === 'optimize' ? <Loader2 className="animate-spin" /> : <Sparkles />}{' '}
              {t('optimize')}
            </Button>
          )}
          {tour.status === 'PLANNED' && (
            <Button size="sm" variant="outline" onClick={onSend} disabled={busy !== null}>
              <Send /> {t('send')}
            </Button>
          )}
          {simulatorEnabled &&
            tour.status !== 'PAUSED' &&
            (tour.demo.running ? (
              <Button size="sm" variant="destructive" onClick={onStopDemo} disabled={busy !== null}>
                <Square /> {t('stopDemo')}
              </Button>
            ) : (
              <span className="inline-flex items-center gap-1">
                <Button size="sm" onClick={() => onDemo(speed)} disabled={busy !== null}>
                  {busy === 'demo' ? <Loader2 className="animate-spin" /> : <Play />} {t('demo')}
                </Button>
                <Select
                  value={speed}
                  onChange={e => setSpeed(Number(e.target.value))}
                  aria-label={t('speed')}
                  className="h-8 w-auto gap-1 px-2 text-xs"
                >
                  {[20, 30, 40, 50, 70, 90].map(v => (
                    <option key={v} value={v}>
                      {v} km/h
                    </option>
                  ))}
                </Select>
              </span>
            ))}
        </div>
      )}
      {far.size > 0 && (
        <p className="mt-2 flex items-start gap-1.5 rounded-md bg-warning/10 p-2 text-xs text-warning">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {t('farWarning')}
        </p>
      )}
      {tour?.status === 'READY' && (
        <p className="mt-2 text-xs text-muted-foreground">{t('sentHint')}</p>
      )}
    </section>
  );
}
