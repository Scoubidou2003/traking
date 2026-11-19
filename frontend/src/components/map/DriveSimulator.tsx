'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import {
  ArrowDown,
  ArrowUp,
  Crosshair,
  ExternalLink,
  Flag,
  Gamepad2,
  Loader2,
  MapPinned,
  Octagon,
  TriangleAlert,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { getMapTileConfig } from '@/lib/env';
import { apiError } from '@/lib/logistics/format';
import { along, bearing, cumulative, distanceM, turnAngle, type LatLng } from '@/lib/logistics/geo';
import { lk, useTour } from '@/hooks/logistics/queries';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import type { LiveCourier } from '@/types/logistics';
import type { SimStop } from './SimulatorMap';
import { cn } from '@/lib/utils';

const SimulatorMap = dynamic(() => import('./SimulatorMap'), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-muted" />,
});

const TICK_MS = 100;
/** A fix every 1.5 s at most, like a phone in a moving vehicle. */
const SEND_EVERY_MS = 1_500;
const ACCEL = 2.2; // m/s²
const BRAKE = 5; // m/s²
/** Speed through a sharp corner (≈ 15 km/h), and how far ahead corners are seen. */
const CORNER_SPEED = 4.2;
const CORNER_LOOKAHEAD_M = 70;
const SHARP_TURN_DEG = 35;
/** Time spent at a stop before driving on, when chaining stops. */
const DWELL_MS = 30_000;
/** Used only when the courier has no position and no stop is geolocated. */
const FALLBACK: LatLng = [45.764, 4.8357];

type Route = {
  path: LatLng[];
  cum: number[];
  /** |turn| in degrees at each vertex. */
  turns: number[];
  travelled: number;
  stopId: string | null;
};

function buildRoute(path: LatLng[], stopId: string | null): Route {
  const turns = path.map((p, i) =>
    i === 0 || i === path.length - 1
      ? 0
      : Math.abs(turnAngle(bearing(path[i - 1], p), bearing(p, path[i + 1])))
  );
  return { path, cum: cumulative(path), turns, travelled: 0, stopId };
}

/** Speed allowed now given the corners and the end of the route ahead. */
function speedLimit(route: Route, cruise: number) {
  const remaining = route.cum[route.cum.length - 1] - route.travelled;
  let limit = Math.min(cruise, Math.max(1.2, remaining / 2.2));
  for (let i = 1; i < route.path.length - 1; i++) {
    const ahead = route.cum[i] - route.travelled;
    if (ahead < 0) continue;
    if (ahead > CORNER_LOOKAHEAD_M) break;
    if (route.turns[i] > SHARP_TURN_DEG) {
      // Brake progressively so the corner is taken at CORNER_SPEED.
      limit = Math.min(limit, Math.sqrt(CORNER_SPEED ** 2 + 2 * BRAKE * 0.6 * ahead));
    }
  }
  return limit;
}

/**
 * Remote control for a courier's vehicle (demo / acceptance only). The vehicle
 * always follows the road network (OSRM route): pick a destination — a stop or
 * any point on the map — then accelerate, brake or stop. Each fix goes through
 * the real location API, so the live map and the recipient's tracking page
 * move exactly as with a real phone.
 */
export function DriveSimulator({ live, onClose }: { live: LiveCourier; onClose: () => void }) {
  const t = useTranslations('app.simulator');
  const qc = useQueryClient();
  const tiles = getMapTileConfig();
  const tour = useTour(live.tour.id);
  const [visited, setVisited] = useState<string[]>([]);

  const stops: (SimStop & { trackingNumber: string; postalCode: string | null })[] = useMemo(
    () =>
      (tour.data?.stops ?? [])
        .filter(s => s.status !== 'REMOVED' && s.shipment.recipient.latitude != null)
        .sort((a, b) => a.sequence - b.sequence)
        .map(s => ({
          id: s.id,
          sequence: s.sequence,
          latitude: s.shipment.recipient.latitude!,
          longitude: s.shipment.recipient.longitude!,
          label: s.shipment.recipient.city,
          done: s.status !== 'PENDING' || visited.includes(s.id),
          trackingNumber: s.shipment.trackingNumber,
          postalCode: s.shipment.recipient.postalCode,
        })),
    [tour.data, visited]
  );
  const nextStop = stops.find(s => !s.done) ?? null;

  // Simulation state lives in refs (10 updates/s); `view` is the rendered snapshot.
  const start: LatLng | null = live.position
    ? [live.position.latitude, live.position.longitude]
    : null;
  const pos = useRef<LatLng | null>(start);
  const heading = useRef(0);
  const speed = useRef(0);
  const route = useRef<Route | null>(null);
  const paused = useRef(false);
  const braking = useRef(false);
  const arrivedAt = useRef<number | null>(null);
  const trail = useRef<LatLng[]>(start ? [start] : []);
  const lastSent = useRef<{ at: number; pos: LatLng | null }>({ at: 0, pos: null });
  const routing = useRef(false);
  const [cruiseKmh, setCruiseKmh] = useState(40);
  const [chain, setChain] = useState(false);
  const [follow, setFollow] = useState(true);
  const [sent, setSent] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [view, setView] = useState({
    pos: start,
    heading: 0,
    speed: 0,
    ahead: [] as LatLng[],
    trail: start ? [start] : ([] as LatLng[]),
    remainingM: null as number | null,
  });

  const driveTo = useCallback(
    async (to: LatLng, stopId: string | null = null) => {
      if (!pos.current || routing.current) return;
      routing.current = true;
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        const r = await logisticsApi.simulatorRoute(pos.current, to);
        if (r.path.length < 2) throw new Error(t('noRoute'));
        // The route starts on the nearest road: the vehicle joins it there.
        pos.current = r.path[0];
        route.current = buildRoute(r.path, stopId);
        paused.current = false;
        arrivedAt.current = null;
      } catch (err) {
        setError(apiError(err).message);
      } finally {
        routing.current = false;
        setBusy(false);
      }
    },
    [t]
  );

  // No position yet: put the vehicle on a road a few hundred metres before the first stop.
  useEffect(() => {
    if (pos.current || !tour.data) return;
    const first = stops.find(s => !s.done) ?? stops[0];
    const origin: LatLng = first ? [first.latitude - 0.006, first.longitude - 0.008] : FALLBACK;
    pos.current = origin;
    trail.current = [origin];
    if (first) {
      void logisticsApi
        .simulatorRoute(origin, [first.latitude, first.longitude])
        .then(r => {
          pos.current = r.path[0];
          trail.current = [r.path[0]];
        })
        .catch(() => undefined);
    }
  }, [tour.data, stops]);

  const send = useCallback(async () => {
    const now = Date.now();
    const p = pos.current;
    if (!p || now - lastSent.current.at < SEND_EVERY_MS) return;
    // Standing still: the server keeps one heartbeat anyway; don't spam it.
    const prev = lastSent.current.pos;
    if (prev && distanceM(prev, p) < 3 && now - lastSent.current.at < 30_000) return;
    lastSent.current = { at: now, pos: p };
    try {
      await logisticsApi.simulatePosition(live.tour.id, {
        latitude: p[0],
        longitude: p[1],
        speedMps: Math.min(60, Math.max(0, speed.current)),
        heading: Math.round(heading.current) % 360,
      });
      setSent(n => n + 1);
      setError(null);
      void qc.invalidateQueries({ queryKey: lk.live });
    } catch (err) {
      const info = apiError(err);
      setError(info.code === 'TRACKING_NOT_ACTIVE' ? t('trackingOff') : info.message);
      speed.current = 0;
      route.current = null;
    }
  }, [live.tour.id, qc, t]);

  // Arrival at a stop: dwell, then (optionally) drive on to the next one.
  const onArrive = useCallback(
    (stopId: string | null) => {
      arrivedAt.current = Date.now();
      const stop = stops.find(s => s.id === stopId);
      if (stop) {
        setVisited(v => [...v, stop.id]);
        setNotice(t('arrived', { n: stop.sequence, city: stop.label }));
      } else {
        setNotice(t('arrivedPoint'));
      }
    },
    [stops, t]
  );

  // Physics loop: the vehicle only ever moves along the current road route.
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!pos.current) return;
      const dt = TICK_MS / 1000;
      const r = route.current;
      if (r) {
        const total = r.cum[r.cum.length - 1];
        const wanted = paused.current || braking.current ? 0 : speedLimit(r, cruiseKmh / 3.6);
        const rate = wanted > speed.current ? ACCEL : braking.current ? BRAKE : BRAKE * 0.6;
        speed.current += Math.max(-rate * dt, Math.min(rate * dt, wanted - speed.current));
        if (speed.current < 0.05 && wanted === 0) speed.current = 0;
        r.travelled = Math.min(total, r.travelled + speed.current * dt);
        const at = along(r.path, r.cum, r.travelled);
        pos.current = at.point;
        heading.current =
          (heading.current + turnAngle(heading.current, at.heading) * Math.min(1, dt * 6) + 360) %
          360;
        const lastTrail = trail.current[trail.current.length - 1];
        if (!lastTrail || distanceM(lastTrail, at.point) > 6) {
          trail.current = [...trail.current.slice(-800), at.point];
        }
        if (total - r.travelled < 0.5) {
          route.current = null;
          speed.current = 0;
          onArrive(r.stopId);
        }
      } else {
        speed.current = 0;
      }
      const cur = route.current;
      const index = cur ? along(cur.path, cur.cum, cur.travelled).index : 0;
      setView({
        pos: pos.current,
        heading: heading.current,
        speed: speed.current,
        ahead: cur ? [pos.current, ...cur.path.slice(index)] : [],
        trail: trail.current,
        remainingM: cur ? cur.cum[cur.cum.length - 1] - cur.travelled : null,
      });
      void send();
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [cruiseKmh, send, onArrive]);

  // Chained tour: after the dwell time at a stop, head for the next one.
  useEffect(() => {
    if (!chain) return;
    const id = window.setInterval(() => {
      if (route.current || routing.current || !nextStop) return;
      if (arrivedAt.current && Date.now() - arrivedAt.current < DWELL_MS) return;
      void driveTo([nextStop.latitude, nextStop.longitude], nextStop.id);
    }, 1_000);
    return () => window.clearInterval(id);
  }, [chain, nextStop, driveTo]);

  // Keyboard: ↑ / Z / W go, ↓ / S brake (hold), Space stop.
  useEffect(() => {
    const handle = (down: boolean) => (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, select')) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (key === ' ') {
        e.preventDefault();
        if (down) paused.current = true;
      } else if (['ArrowUp', 'z', 'w'].includes(key)) {
        e.preventDefault();
        if (down) paused.current = false;
      } else if (['ArrowDown', 's'].includes(key)) {
        e.preventDefault();
        braking.current = down;
      }
    };
    const kd = handle(true);
    const ku = handle(false);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    return () => {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
    };
  }, []);

  const brakeHold = {
    onPointerDown: (e: React.PointerEvent) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      braking.current = true;
    },
    onPointerUp: () => (braking.current = false),
    onPointerCancel: () => (braking.current = false),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };

  const kmh = Math.round(view.speed * 3.6);
  const fmt = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Gamepad2 className="h-5 w-5 text-brand" />
          <div>
            <p className="font-semibold">{t('title', { name: live.courier.displayName })}</p>
            <p className="text-xs text-muted-foreground">
              {live.tour.code} · {t('demoOnly')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={kmh > 0 ? 'success' : 'neutral'} dot={kmh > 0}>
            {kmh > 0 ? t('moving', { kmh }) : t('stopped')}
          </Badge>
          <Badge tone="neutral">{t('sent', { count: sent })}</Badge>
          <Button variant="outline" size="sm" onClick={onClose}>
            {t('close')}
          </Button>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_280px]">
        <div className="relative h-[60vh] min-h-80 overflow-hidden rounded-lg border bg-muted">
          {view.pos && (
            <SimulatorMap
              position={view.pos}
              heading={view.heading}
              moving={kmh > 0}
              trail={view.trail}
              stops={stops}
              route={view.ahead}
              follow={follow}
              onPick={(lat, lng) => {
                const stop = stops.find(
                  s => !s.done && distanceM([s.latitude, s.longitude], [lat, lng]) < 1
                );
                void driveTo([lat, lng], stop?.id ?? null);
              }}
              tileUrl={tiles.url}
              attribution={tiles.attribution}
              className="h-full w-full"
            />
          )}
          <p className="pointer-events-none absolute bottom-2 left-2 z-[400] rounded bg-card/90 px-2 py-1 text-xs shadow">
            {busy ? (
              <span className="inline-flex items-center gap-1">
                <Loader2 className="h-3 w-3 animate-spin" /> {t('routing')}
              </span>
            ) : (
              t('clickHint')
            )}
          </p>
        </div>

        <div className="space-y-3">
          {error && (
            <p className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {error}
            </p>
          )}
          {notice && !error && (
            <p className="flex items-start gap-2 rounded-lg border border-brand/30 bg-accent p-3 text-sm">
              <MapPinned className="mt-0.5 h-4 w-4 shrink-0 text-brand" /> {notice}
            </p>
          )}

          <section className="rounded-lg border bg-card p-3">
            <p className="mb-2 text-sm font-medium">{t('remote')}</p>
            <div className="flex items-center justify-center gap-2 select-none">
              <PadButton label={t('forward')} onClick={() => (paused.current = false)}>
                <ArrowUp />
              </PadButton>
              <PadButton label={t('stop')} onClick={() => (paused.current = true)} danger>
                <Octagon />
              </PadButton>
              <PadButton label={t('brake')} {...brakeHold}>
                <ArrowDown />
              </PadButton>
            </div>
            <p className="mt-2 text-center text-xs text-muted-foreground">{t('keysHint')}</p>
            {view.remainingM !== null && (
              <p className="mt-1 text-center text-xs">
                {t('remaining', { d: fmt(view.remainingM) })}
              </p>
            )}
          </section>

          <section className="space-y-2 rounded-lg border bg-card p-3">
            <label
              className="flex items-center justify-between text-sm font-medium"
              htmlFor="cruise"
            >
              {t('maxSpeed')} <span className="font-code">{cruiseKmh} km/h</span>
            </label>
            <input
              id="cruise"
              type="range"
              min={10}
              max={110}
              step={5}
              value={cruiseKmh}
              onChange={e => setCruiseKmh(Number(e.target.value))}
              className="w-full accent-brand"
            />
            <Button
              className="w-full"
              disabled={!nextStop || busy}
              onClick={() =>
                nextStop && driveTo([nextStop.latitude, nextStop.longitude], nextStop.id)
              }
            >
              <Flag /> {nextStop ? t('toNextStop', { n: nextStop.sequence }) : t('noStop')}
            </Button>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4"
                checked={chain}
                onChange={e => setChain(e.target.checked)}
              />
              <span>{t('chain', { s: DWELL_MS / 1000 })}</span>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={follow}
                onChange={e => setFollow(e.target.checked)}
              />
              <Crosshair className="h-4 w-4" /> {t('follow')}
            </label>
          </section>

          {nextStop && (
            <section className="space-y-1 rounded-lg border bg-card p-3 text-sm">
              <p className="font-medium">{t('ownerView')}</p>
              <a
                href={`/track/${nextStop.trackingNumber}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-code text-xs text-brand hover:underline"
              >
                {nextStop.trackingNumber} <ExternalLink className="h-3 w-3" />
              </a>
              {nextStop.postalCode && (
                <p className="text-xs text-muted-foreground">
                  {t('ownerCode', { code: nextStop.postalCode })}
                </p>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function PadButton({
  label,
  children,
  danger,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; danger?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'flex h-12 w-12 touch-none items-center justify-center rounded-xl border bg-muted transition active:scale-95 active:bg-accent [&_svg]:h-5 [&_svg]:w-5',
        danger && 'border-destructive/40 text-destructive'
      )}
      {...props}
    >
      {children}
    </button>
  );
}
