'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import {
  Hourglass,
  KeyRound,
  MapPin,
  Navigation,
  PauseCircle,
  Radio,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { IconInput } from '@/components/ui/password-input';
import { FormError } from '@/components/auth/AuthCard';
import { MapView, type MapMarker } from '@/components/map/MapView';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { apiError, formatRelative } from '@/lib/logistics/format';
import type { LiveDelivery as LiveData } from '@/types/logistics';
import { cn } from '@/lib/utils';
import { useGlide } from './useGlide';

const REFRESH_MS = 5_000;

const KEY = (n: string) => `hexatrace:recipient-token:${n}`;

function readToken(n: string): string | null {
  try {
    return sessionStorage.getItem(KEY(n));
  } catch {
    return null;
  }
}

function forgetToken(n: string) {
  try {
    sessionStorage.removeItem(KEY(n));
  } catch {
    // nothing stored
  }
}

/** 2 min, 1 h 05 */
function formatDuration(seconds: number) {
  const m = Math.max(1, Math.round(seconds / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

/**
 * Live map of the parcel on the public tracking page. Opens straight away with
 * the tracking number (random, not guessable). A carrier can require the
 * "manage my delivery" check (postal code / last 4 phone digits) in its
 * settings; the API then answers VERIFICATION_REQUIRED and the form appears.
 * Before the courier leaves, the map shows the journey (agencies, destination).
 */
export function LiveDelivery({
  trackingNumber,
  outForDelivery,
}: {
  trackingNumber: string;
  outForDelivery: boolean;
}) {
  const t = useTranslations('app.live');
  // undefined until the tab's stored token (if any) has been read after hydration.
  const [token, setToken] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage is client-only
    setToken(readToken(trackingNumber));
  }, [trackingNumber]);

  const live = useQuery({
    queryKey: ['live-delivery', trackingNumber, token],
    queryFn: () => logisticsApi.liveDelivery(trackingNumber, token),
    enabled: token !== undefined,
    refetchInterval: REFRESH_MS,
    retry: false,
    meta: { silent: true },
  });
  const failure = live.isError ? apiError(live.error) : null;

  // An expired verification: forget it and try again with the number alone.
  useEffect(() => {
    if (failure?.status === 401 && token) {
      forgetToken(trackingNumber);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setToken(null);
    }
  }, [failure?.status, token, trackingNumber]);

  if (failure?.status === 401 && !token) {
    return (
      <VerifyForm
        trackingNumber={trackingNumber}
        outForDelivery={outForDelivery}
        onVerified={setToken}
      />
    );
  }
  if (token === undefined || live.isLoading) {
    return <div className="h-80 animate-pulse border-t bg-muted" />;
  }
  if (!live.data) {
    return (
      <p className="border-t p-5 text-sm text-muted-foreground">
        <Radio className="mr-1 inline h-4 w-4" /> {t('unreachable')}
      </p>
    );
  }
  return live.data.available ? <LiveMap data={live.data} /> : <JourneyMap data={live.data} />;
}

/** Courier on the way: vehicle gliding along the roads, moving / stopped, distance. */
function LiveMap({ data: d }: { data: Extract<LiveData, { available: true }> }) {
  const t = useTranslations('app.live');
  const locale = useLocale();
  const glide = useGlide(d.trail, REFRESH_MS);

  const markers: MapMarker[] = [
    {
      id: 'courier',
      latitude: glide?.point[0] ?? d.position.latitude,
      longitude: glide?.point[1] ?? d.position.longitude,
      heading: glide?.heading ?? 0,
      label: t('courier'),
      tone: d.motion === 'STALE' ? 'stale' : 'live',
    },
    ...(d.destination
      ? [
          {
            id: 'dest',
            latitude: d.destination.latitude,
            longitude: d.destination.longitude,
            label: d.destination.relay
              ? t('relayPoint', { name: d.destination.relay.name })
              : d.destination.approximate
                ? t('destinationArea')
                : t('destination'),
            tone: 'stop' as const,
            // Not verified: an area that contains the address, never a pin that
            // would look like the door (and put the vehicle "elsewhere").
            areaRadiusM: d.destination.approximate ? d.destination.radiusM : undefined,
          },
        ]
      : []),
  ];
  // "Arrived" and "near" come from the server: the same rule as the company's
  // dispatch board, so both screens always say the same thing.
  const atDoor = d.arrival === 'AT_DOOR';
  const near = d.arrival === 'NEAR';
  const state = atDoor && d.motion !== 'STALE' ? 'HERE' : d.motion;
  const motion = {
    HERE: { icon: MapPin, cls: 'bg-brand/15 text-brand', label: t('here') },
    MOVING: { icon: Navigation, cls: 'bg-success/15 text-success', label: t('moving') },
    STOPPED: {
      icon: PauseCircle,
      cls: 'bg-warning/15 text-warning',
      label: t('stopped', { since: formatDuration(d.stoppedForSeconds ?? 0) }),
    },
    STALE: { icon: Radio, cls: 'bg-muted text-muted-foreground', label: t('stale') },
  }[state];
  const MotionIcon = motion.icon;

  return (
    <section className="border-t">
      {atDoor && (
        <p className="ht-fade-up mx-5 mt-5 flex items-center gap-2 rounded-xl bg-brand px-4 py-3 text-sm font-semibold text-brand-foreground">
          <Truck className="h-5 w-5" /> {t('atDoor')}
        </p>
      )}
      {near && (
        <p className="ht-fade-up mx-5 mt-5 flex items-center gap-2 rounded-xl bg-accent px-4 py-3 text-sm font-semibold text-accent-foreground">
          <Truck className="h-5 w-5 text-brand" /> {t('near')}
        </p>
      )}
      <div className="grid gap-3 p-5 sm:grid-cols-3">
        <div
          className={cn(
            'flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium',
            motion.cls
          )}
        >
          <MotionIcon className={cn('h-4 w-4', state === 'MOVING' && 'animate-pulse')} />{' '}
          {motion.label}
        </div>
        <div className="rounded-xl bg-muted/60 px-3 py-2 text-sm">
          <span className="text-muted-foreground">{t('stopsBefore')}</span>{' '}
          <strong>
            {d.stopsBefore === null ? '—' : d.stopsBefore === 0 ? t('youreNext') : d.stopsBefore}
          </strong>
        </div>
        <div className="rounded-xl bg-muted/60 px-3 py-2 text-sm">
          <span className="text-muted-foreground">{t('distance')}</span>{' '}
          <strong>
            {d.distanceToDestinationM === null
              ? '—'
              : d.distanceToDestinationM < 1000
                ? `${d.distanceToDestinationM} m`
                : `${(d.distanceToDestinationM / 1000).toFixed(1)} km`}
          </strong>
        </div>
      </div>
      <MapView markers={markers} path={glide?.trail ?? d.trail} className="mx-5 h-80 sm:h-96" />
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 p-5 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <MapPin className="h-3.5 w-3.5" />{' '}
          {t('lastUpdate', { ago: formatRelative(d.position.ageSeconds, locale) })}
          {d.position.accuracyM != null && ` · ± ${Math.round(d.position.accuracyM)} m`}
        </span>
        <span>{t('refresh')}</span>
        <span>{t('disclaimer')}</span>
      </p>
    </section>
  );
}

/** Before (or between) live phases: where the parcel is on its journey. */
function JourneyMap({ data: d }: { data: Extract<LiveData, { available: false }> }) {
  const t = useTranslations('app.live');
  const { origin, hub, stage } = d.journey;
  const here =
    stage === 'SENDER' || stage === 'ORIGIN'
      ? origin
      : stage === 'HUB' || stage === 'COURIER'
        ? (hub ?? origin)
        : null;

  const markers: MapMarker[] = [];
  if (origin && origin !== here) {
    markers.push({
      id: 'origin',
      latitude: origin.latitude,
      longitude: origin.longitude,
      label: t('journey.origin', { city: origin.city }),
      tone: 'done',
    });
  }
  // For a collection point the arrival agency is the destination itself.
  const hubIsArrival = !!d.destination?.relay;
  if (hub && hub !== here && !hubIsArrival && hub.latitude !== origin?.latitude) {
    markers.push({
      id: 'hub',
      latitude: hub.latitude,
      longitude: hub.longitude,
      label: t('journey.hub', { city: hub.city }),
      tone: 'stop',
    });
  }
  if (d.destination) {
    markers.push({
      id: 'dest',
      latitude: d.destination.latitude,
      longitude: d.destination.longitude,
      label: d.destination.relay
        ? t('relayPoint', { name: d.destination.relay.name })
        : d.destination.approximate
          ? t('destinationArea')
          : t('destination'),
      tone: 'stop',
      areaRadiusM: d.destination.approximate ? d.destination.radiusM : undefined,
    });
  }
  // The planned journey, departure → arrival. For an unverified viewer the end
  // is the blurred area's centre, which is not the door; at country scale the
  // line is what makes the arrival visible.
  const path: [number, number][] | undefined =
    origin && d.destination
      ? [
          [origin.latitude, origin.longitude],
          [d.destination.latitude, d.destination.longitude],
        ]
      : undefined;
  if (here) {
    markers.push({
      id: 'here',
      latitude: here.latitude,
      longitude: here.longitude,
      label: t('journey.here', { city: here.city }),
      tone: 'live',
    });
  }

  return (
    <section className="border-t">
      <div className="flex items-start gap-3 p-5 text-sm">
        <Hourglass className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
        <div>
          <p className="font-medium">{t(`unavailable.${d.reason}`)}</p>
          <p className="text-muted-foreground">
            {t(`journey.stage.${stage}`, { city: here?.city ?? '' })} {t('autoRefresh')}
          </p>
        </div>
      </div>
      {markers.length > 0 && (
        <MapView markers={markers} path={path} className="mx-5 mb-5 h-72 sm:h-80" />
      )}
    </section>
  );
}

/** Shown only when the carrier requires the recipient check. */
function VerifyForm({
  trackingNumber,
  outForDelivery,
  onVerified,
}: {
  trackingNumber: string;
  outForDelivery: boolean;
  onVerified: (token: string) => void;
}) {
  const t = useTranslations('app.live');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <section className="border-t bg-gradient-to-br from-accent/60 to-transparent p-5">
      <div className="flex items-start gap-3">
        <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand text-brand-foreground">
          <Truck className="h-5 w-5" />
          {outForDelivery && (
            <span className="absolute -right-0.5 -top-0.5 h-3 w-3 animate-ping rounded-full bg-brand" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{outForDelivery ? t('titleLive') : t('titleSoon')}</h2>
          <p className="text-sm text-muted-foreground">
            {outForDelivery ? t('introLive') : t('introSoon')}
          </p>
        </div>
      </div>
      <form
        className="mt-4 flex flex-col gap-2 sm:flex-row"
        onSubmit={async e => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            const res = await logisticsApi.verifyRecipient(trackingNumber, code.trim());
            try {
              sessionStorage.setItem(KEY(trackingNumber), res.token);
            } catch {
              // the verification simply will not be remembered
            }
            onVerified(res.token);
          } catch (err) {
            setError(apiError(err).status === 429 ? t('tooMany') : t('badCode'));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="flex-1">
          <IconInput
            icon={KeyRound}
            value={code}
            onChange={e => setCode(e.target.value)}
            placeholder={t('codePlaceholder')}
            aria-label={t('codePlaceholder')}
            className="h-11 bg-card"
            autoComplete="off"
          />
        </div>
        <Button type="submit" size="lg" className="h-11" disabled={busy || !code.trim()}>
          <ShieldCheck /> {t('unlock')}
        </Button>
      </form>
      <FormError message={error} />
      <p className="mt-2 text-xs text-muted-foreground">{t('why')}</p>
    </section>
  );
}
