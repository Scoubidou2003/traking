'use client';

import dynamic from 'next/dynamic';
import { useMemo, useRef, useState } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { CheckSquare, Crosshair, MapPinOff, Maximize2, Package, Plus, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ErrorState, LoadingRows } from '@/components/app/states';
import { getMapTileConfig } from '@/lib/env';
import { apiError } from '@/lib/logistics/format';
import { toastService } from '@/lib/toast/toastService';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { useAgencies, useOrganization } from '@/hooks/logistics/queries';
import { DEFAULT_COUNTRY } from '@/lib/logistics/countries';
import type { DispatchCourier, DispatchParcel } from '@/types/logistics';
import { cn } from '@/lib/utils';
import { courierColor } from './colors';
import { CourierCard, DRAG_MIME } from './CourierCard';
import { draftOriginId, NewParcelForm, type ParcelDraft } from './NewParcelForm';
import type { MapStop, MapTour } from './DispatchMap';
import { mainArea } from './area';

const DispatchMap = dynamic(() => import('./DispatchMap'), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-muted" />,
});

type LatLng = [number, number];
const POLL_MS = 4_000;
const BOARD_KEY = ['dispatch', 'board'] as const;

/**
 * The whole delivery flow on one screen: create a parcel (address
 * suggestions, pin on the map), give it to a courier (drag & drop or select +
 * click), see the road route in the best order, launch, and watch vehicles
 * move live. Built on the existing tour rules — nothing here bypasses them.
 */
export function DispatchBoard() {
  const t = useTranslations('app.dispatch');
  const locale = useLocale();
  const qc = useQueryClient();
  const dragging = useRef(false);
  const tiles = getMapTileConfig();
  const org = useOrganization();
  const board = useQuery({
    queryKey: BOARD_KEY,
    queryFn: logisticsApi.dispatchBoard,
    // Frozen while something is being dragged: rows must not move under the pointer.
    refetchInterval: () => (dragging.current ? false : POLL_MS),
    meta: { silent: true },
  });

  const [selected, setSelected] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<ParcelDraft>({ address: null, at: null });
  const [flyTo, setFlyTo] = useState<LatLng | null>(null);
  const [busy, setBusy] = useState<{ courierId: string; action: string } | null>(null);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [placing, setPlacing] = useState<{ id: string; name: string } | null>(null);
  const [fitRequest, setFitRequest] = useState<{ points: LatLng[]; nonce: number } | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const fit = (points: LatLng[]) => setFitRequest(f => ({ points, nonce: (f?.nonce ?? 0) + 1 }));
  // Departure of the parcel being created: shown on the map with its arrival.
  const agencies = useAgencies();
  const departureOf = (d: ParcelDraft) => {
    const a = agencies.data?.find(x => x.id === draftOriginId(d, agencies.data));
    return a && a.latitude != null && a.longitude != null
      ? { at: [a.latitude, a.longitude] as LatLng, label: `${a.code} — ${a.name}` }
      : null;
  };
  const departure = creating ? departureOf(draft) : null;
  /** Frames the departure and, once known, the arrival. */
  const frameJourney = (d: ParcelDraft) => {
    const from = departureOf(d);
    if (from && d.at) fit([from.at, d.at]);
    else if (from) setFlyTo(from.at);
    else if (d.at) setFlyTo(d.at);
  };
  const focusOn = (c: DispatchCourier, extra: LatLng[] = []) => {
    setFocus(c.id);
    fit([...tourPoints(c), ...extra]);
  };

  const data = board.data;
  const couriers = useMemo(() => data?.couriers ?? [], [data]);
  const colorOf = useMemo(
    () => new Map(couriers.map((c, i) => [c.id, courierColor(i)])),
    [couriers]
  );

  // Road route of each tour, refreshed when its pending stops change.
  const routeKeys = couriers.map(c => {
    const pending = (c.tour?.stops ?? [])
      .filter(s => s.status === 'PENDING' && s.shipment.recipient.latitude != null)
      .map(s => s.shipment.id);
    return { courier: c, key: pending.join(','), status: c.tour?.status };
  });
  const routes = useQueries({
    queries: routeKeys.map(({ courier, key, status }) => ({
      queryKey: ['dispatch', 'route', courier.tour?.id, key, status],
      queryFn: () => logisticsApi.dispatchRoute(courier.tour!.id),
      enabled: !!courier.tour && key.length > 0,
      staleTime: Infinity,
      // On the road the route starts at the vehicle: redraw it as it moves.
      refetchInterval: status === 'IN_PROGRESS' ? 30_000 : (false as const),
      retry: false,
      meta: { silent: true },
    })),
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ['dispatch'] });

  const run = async (courierId: string, action: string, fn: () => Promise<unknown>) => {
    setBusy({ courierId, action });
    try {
      await fn();
      await refresh();
    } catch (err) {
      toastService.error(apiError(err).message);
    } finally {
      setBusy(null);
    }
  };

  const assign = (courier: DispatchCourier, ids: string[] | null) => {
    const shipmentIds = ids ?? selected;
    if (shipmentIds.length === 0) return;
    void run(courier.id, 'assign', async () => {
      await logisticsApi.dispatchAssign(shipmentIds, courier.id);
      setSelected(s => s.filter(id => !shipmentIds.includes(id)));
      const names = unassigned.filter(p => shipmentIds.includes(p.id)).map(p => p.recipient.name);
      toastService.success(
        names.length === 1
          ? t('givenOne', { parcel: names[0], name: courier.displayName })
          : t('given', { count: shipmentIds.length, name: courier.displayName })
      );
      // Show where the parcels went: the courier's tour, in their colour.
      const given = unassigned.filter(p => shipmentIds.includes(p.id));
      focusOn(courier, given.flatMap(locatedAt));
      setHighlighted(shipmentIds[0]);
    });
  };

  /** Put a parcel whose address could not be located at the clicked point. */
  const place = (at: LatLng) => {
    if (!placing) return;
    const { id } = placing;
    setPlacing(null);
    void run('', 'place', async () => {
      await logisticsApi.dispatchLocate(id, at);
      setHighlighted(id);
      toastService.success(t('placed'));
    });
  };
  /** Placing by hand: first zoom to street level around the parcel's town. */
  const startPlacing = (id: string, name: string) => {
    setCreating(false);
    setPlacing({ id, name });
    const parcel =
      unassigned.find(p => p.id === id) ??
      couriers.flatMap(c => c.tour?.stops ?? []).find(s => s.shipment.id === id)?.shipment;
    const town = [parcel?.recipient.postalCode, parcel?.recipient.city].filter(Boolean).join(' ');
    const fallback = () => fit(mainArea(allPoints));
    if (town.length < 3) return fallback();
    logisticsApi
      .geoSearch(town, fallbackCenter)
      .then(found => (found[0] ? setFlyTo([found[0].latitude, found[0].longitude]) : fallback()))
      .catch(fallback);
  };

  const copyLink = async (trackingNumber: string) => {
    const url = `${window.location.origin}/${locale}/track/${trackingNumber}`;
    try {
      await navigator.clipboard.writeText(url);
      toastService.success(t('linkCopied'));
    } catch {
      window.prompt(t('copyLink'), url);
    }
  };

  const reverse = async (at: LatLng) => {
    setDraft({ address: null, at });
    try {
      const a = await logisticsApi.geoReverse(at[0], at[1]);
      if (a) setDraft({ address: { ...a, latitude: at[0], longitude: at[1] }, at });
    } catch {
      // the pin stays; the address can still be typed
    }
  };

  // --- map model -----------------------------------------------------------------
  const unassigned = data?.unassigned ?? [];
  const mapParcels = unassigned
    .filter(p => p.recipient.latitude != null && p.recipient.longitude != null)
    .map(p => ({
      id: p.id,
      at: [p.recipient.latitude!, p.recipient.longitude!] as LatLng,
      label: `${p.recipient.name} · ${p.recipient.addressLine1}, ${p.recipient.city}`,
      selected: selected.includes(p.id),
    }));
  const mapTours: MapTour[] = couriers
    .filter(c => c.tour || c.position)
    .map((c, i) => {
      const arrived = new Set(c.tour?.arrivedShipmentIds ?? []);
      const stops: MapStop[] = (c.tour?.stops ?? []).flatMap((s, n) =>
        s.shipment.recipient.latitude != null && s.shipment.recipient.longitude != null
          ? [
              {
                shipmentId: s.shipment.id,
                at: [s.shipment.recipient.latitude, s.shipment.recipient.longitude] as LatLng,
                number: n + 1,
                label: `${s.shipment.recipient.name} · ${s.shipment.recipient.city}`,
                state:
                  s.status === 'DELIVERED'
                    ? 'delivered'
                    : s.status === 'FAILED'
                      ? 'failed'
                      : arrived.has(s.shipment.id)
                        ? 'arrived'
                        : 'pending',
              } satisfies MapStop,
            ]
          : []
      );
      const index = couriers.indexOf(c);
      return {
        key: c.id,
        color: colorOf.get(c.id) ?? courierColor(i),
        stops,
        route: routes[index]?.data?.path ?? [],
        dimmed: focus !== null && focus !== c.id,
        vehicle: c.position
          ? {
              at: [c.position.latitude, c.position.longitude] as LatLng,
              heading: c.position.heading,
              trail: c.position.trail,
              label: c.displayName,
            }
          : null,
      };
    });
  const allPoints: LatLng[] = [
    ...mapParcels.map(p => p.at),
    ...mapTours.flatMap(m => [...m.stops.map(s => s.at), ...(m.vehicle ? [m.vehicle.at] : [])]),
  ];
  const firstAgency = mapParcels[0]?.at ?? mapTours.find(m => m.stops[0])?.stops[0].at;
  const fallbackCenter: LatLng = firstAgency ?? [45.764, 4.8357];

  if (board.isLoading) return <LoadingRows rows={6} />;
  if (board.isError || !data)
    return <ErrorState error={board.error} onRetry={() => board.refetch()} />;

  const toggle = (id: string) =>
    setSelected(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id]));

  return (
    <div className="flex h-[calc(100dvh-7.5rem)] min-h-[560px] flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t('title')}</h1>
          <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
        </div>
        <Steps />
      </div>

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="relative min-h-[320px] overflow-hidden rounded-xl border bg-muted">
          <DispatchMap
            parcels={mapParcels}
            tours={mapTours}
            draft={creating ? draft.at : null}
            departure={departure}
            flyTo={flyTo}
            glideMs={POLL_MS}
            onParcelClick={toggle}
            onStopClick={id => setHighlighted(id)}
            fitRequest={fitRequest}
            placing={!!placing}
            onMapClick={at => (placing ? place(at) : creating ? void reverse(at) : undefined)}
            onDraftMove={at => void reverse(at)}
            tileUrl={tiles.url}
            attribution={tiles.attribution}
            fallbackCenter={fallbackCenter}
            className="h-full w-full"
          />
          <Legend />
          <button
            type="button"
            onClick={() => {
              setFocus(null);
              fit(allPoints);
            }}
            className="absolute right-2 top-2 z-[400] inline-flex items-center gap-1 rounded-lg border bg-card/95 px-2.5 py-1.5 text-xs font-medium shadow hover:bg-muted"
          >
            <Maximize2 className="h-3.5 w-3.5" /> {t('showAll')}
          </button>
          {placing && (
            <div className="absolute inset-x-2 top-12 z-[400] flex items-center justify-between gap-2 rounded-lg border-2 border-brand bg-card px-3 py-2 text-sm shadow-lg">
              <span className="inline-flex items-center gap-2">
                <Crosshair className="h-4 w-4 text-brand" />
                {t('placeHint', { name: placing.name })}
              </span>
              <Button size="sm" variant="outline" onClick={() => setPlacing(null)}>
                {t('cancel')}
              </Button>
            </div>
          )}
        </div>

        <aside className="min-h-0 space-y-3 overflow-y-auto pr-1">
          {creating ? (
            <NewParcelForm
              draft={draft}
              onDraft={(d, fly) => {
                setDraft(d);
                // A new departure or a picked address: show the whole journey.
                if (fly || d.originId !== draft.originId) frameJourney(d);
              }}
              couriers={couriers}
              defaultCountry={org.data?.countryCode || DEFAULT_COUNTRY}
              near={fallbackCenter}
              onCreated={id => {
                setCreating(false);
                setDraft({ address: null, at: null });
                setHighlighted(id);
                toastService.success(t('created'));
                void refresh();
              }}
              onCancel={() => {
                setCreating(false);
                setDraft({ address: null, at: null });
              }}
            />
          ) : (
            <Button
              className="w-full"
              size="lg"
              onClick={() => {
                setCreating(true);
                frameJourney(draft);
              }}
            >
              <Plus /> {t('newParcel')}
            </Button>
          )}

          <section className="rounded-xl border bg-card p-3">
            <div className="mb-2 flex items-center justify-between">
              <p className="font-semibold">{t('toDeliver', { count: unassigned.length })}</p>
              {unassigned.length > 0 && (
                <button
                  type="button"
                  className="text-xs text-brand hover:underline"
                  onClick={() =>
                    setSelected(s =>
                      s.length === unassigned.length ? [] : unassigned.map(p => p.id)
                    )
                  }
                >
                  {selected.length === unassigned.length ? t('selectNone') : t('selectAll')}
                </button>
              )}
            </div>
            {unassigned.length === 0 ? (
              <p className="py-3 text-center text-sm text-muted-foreground">
                {t('nothingToDeliver')}
              </p>
            ) : (
              <ul className="space-y-1">
                {unassigned.map(p => {
                  const on = selected.includes(p.id);
                  return (
                    <li
                      key={p.id}
                      draggable
                      onDragEnd={() => (dragging.current = false)}
                      onDragStart={e => {
                        dragging.current = true;
                        const ids = on ? selected : [p.id];
                        e.dataTransfer.setData(DRAG_MIME, JSON.stringify(ids));
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      className={cn(
                        'flex cursor-grab items-center gap-2 rounded-lg border px-2 py-1.5 text-sm active:cursor-grabbing',
                        on ? 'border-brand bg-accent' : 'border-transparent hover:bg-muted/60',
                        highlighted === p.id && 'ring-2 ring-brand'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => toggle(p.id)}
                        aria-label={on ? t('unselect') : t('select')}
                        className="text-muted-foreground"
                      >
                        {on ? (
                          <CheckSquare className="h-4 w-4 text-brand" />
                        ) : (
                          <Square className="h-4 w-4" />
                        )}
                      </button>
                      <Package className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <button
                        type="button"
                        className="min-w-0 flex-1 truncate text-left"
                        onClick={() => {
                          toggle(p.id);
                          if (p.recipient.latitude != null)
                            setFlyTo([p.recipient.latitude, p.recipient.longitude!]);
                        }}
                        title={`${p.recipient.addressLine1}, ${p.recipient.city} · ${p.trackingNumber}`}
                      >
                        {p.recipient.name}
                        <span className="text-muted-foreground"> · {p.recipient.city}</span>
                      </button>
                      {p.recipient.latitude == null && (
                        <button
                          type="button"
                          onClick={() => startPlacing(p.id, p.recipient.name)}
                          className="inline-flex items-center gap-1 rounded-md bg-warning/15 px-1.5 py-0.5 text-[11px] font-medium text-warning hover:bg-warning/25"
                          title={t('noPosition')}
                        >
                          <MapPinOff className="h-3 w-3" /> {t('placeOnMap')}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {unassigned.length > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">{t('dragHint')}</p>
            )}
          </section>

          <div className="space-y-2">
            <p className="px-1 text-sm font-semibold">
              {t('couriers', { count: couriers.length })}
            </p>
            {couriers.length === 0 && (
              <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
                {t('noCouriers')}
              </p>
            )}
            {couriers.map((c, i) => {
              const tourId = c.tour?.id;
              const doing = busy?.courierId === c.id ? busy.action : busy ? 'other' : null;
              return (
                <CourierCard
                  key={c.id}
                  courier={c}
                  color={colorOf.get(c.id) ?? courierColor(i)}
                  route={routes[i]?.data}
                  routeLoading={routes[i]?.isFetching ?? false}
                  selectedCount={selected.length}
                  simulatorEnabled={data.simulatorEnabled}
                  busy={doing}
                  highlighted={highlighted}
                  onAssign={ids => assign(c, ids)}
                  onUnassign={id =>
                    void run(c.id, 'unassign', () => logisticsApi.dispatchUnassign(id))
                  }
                  onReorder={ids =>
                    tourId && void run(c.id, 'reorder', () => logisticsApi.reorderTour(tourId, ids))
                  }
                  onOptimize={() =>
                    tourId &&
                    void run(c.id, 'optimize', async () => {
                      await logisticsApi.dispatchOptimize(tourId);
                      toastService.success(t('optimized'));
                    })
                  }
                  onSend={() =>
                    tourId &&
                    void run(c.id, 'send', async () => {
                      await logisticsApi.dispatchSend(tourId);
                      toastService.success(t('sentToast', { name: c.displayName }));
                    })
                  }
                  onDemo={speed =>
                    tourId &&
                    void run(c.id, 'demo', async () => {
                      await logisticsApi.dispatchDemo(tourId, speed);
                      focusOn(c);
                      toastService.success(t('demoStarted', { name: c.displayName }));
                    })
                  }
                  onStopDemo={() =>
                    tourId && void run(c.id, 'demo', () => logisticsApi.dispatchStopDemo(tourId))
                  }
                  onCopyLink={n => void copyLink(n)}
                  onPlace={startPlacing}
                  onFocusTour={() => focusOn(c)}
                  onFocusStop={id => {
                    setHighlighted(id);
                    const s = c.tour?.stops.find(x => x.shipment.id === id);
                    if (s?.shipment.recipient.latitude != null)
                      setFlyTo([s.shipment.recipient.latitude, s.shipment.recipient.longitude!]);
                  }}
                />
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
}

function locatedAt(p: DispatchParcel): LatLng[] {
  return p.recipient.latitude != null && p.recipient.longitude != null
    ? [[p.recipient.latitude, p.recipient.longitude]]
    : [];
}

/** Stops and vehicle of a courier, to frame them on the map. */
function tourPoints(c: DispatchCourier): LatLng[] {
  return [
    ...(c.tour?.stops ?? []).flatMap(s => locatedAt(s.shipment)),
    ...(c.position ? [[c.position.latitude, c.position.longitude] as LatLng] : []),
  ];
}

function Steps() {
  const t = useTranslations('app.dispatch');
  return (
    <ol className="hidden items-center gap-2 text-xs text-muted-foreground md:flex">
      {(['step1', 'step2', 'step3'] as const).map((k, i) => (
        <li key={k} className="flex items-center gap-1.5">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-[11px] font-semibold text-brand-foreground">
            {i + 1}
          </span>
          {t(k)}
          {i < 2 && <span className="mx-1 text-border">—</span>}
        </li>
      ))}
    </ol>
  );
}

function Legend() {
  const t = useTranslations('app.dispatch');
  return (
    <div className="pointer-events-none absolute bottom-2 left-2 z-[400] flex flex-wrap gap-x-3 gap-y-1 rounded-lg bg-card/90 px-2 py-1 text-[11px] shadow">
      <span className="inline-flex items-center gap-1">
        <span className="h-3 w-3 rounded bg-slate-500" /> {t('legend.toDeliver')}
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="h-3 w-3 rounded-full border-2 border-brand bg-white" /> {t('legend.stop')}
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="h-3 w-3 rounded-full bg-amber-500" /> {t('legend.arrived')}
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="h-3 w-3 rounded-full bg-[#2f8a57]" /> {t('legend.delivered')}
      </span>
    </div>
  );
}
