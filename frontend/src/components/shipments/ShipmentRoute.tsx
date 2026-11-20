'use client';

import { useTranslations } from 'next-intl';
import { ArrowRight, Flag, Warehouse } from 'lucide-react';
import { MapView, type MapMarker } from '@/components/map/MapView';
import { cn } from '@/lib/utils';

export interface RoutePoint {
  /** e.g. "Agence de départ", "Point relais", "Livraison à domicile". */
  kind: string;
  /** Agency name or recipient name. */
  title: string;
  /** Address lines, already formatted. */
  lines: string[];
  latitude?: number | null;
  longitude?: number | null;
  /** Shown as an area of this radius (metres) instead of a pin. */
  areaRadiusM?: number;
}

const located = (p: RoutePoint | null): p is RoutePoint & { latitude: number; longitude: number } =>
  !!p && p.latitude != null && p.longitude != null;

/**
 * Where the parcel leaves from and where it arrives, side by side, with both
 * points on a map. Used when creating a parcel, on its page and for the
 * recipient, so everyone sees the same journey.
 */
export function ShipmentRoute({
  departure,
  arrival,
  emptyDeparture,
  emptyArrival,
  mapClassName,
  notLocatedHint,
}: {
  departure: RoutePoint | null;
  arrival: RoutePoint | null;
  emptyDeparture?: string;
  emptyArrival?: string;
  mapClassName?: string;
  /** Shown under the map when a chosen point has no position yet. */
  notLocatedHint?: string;
}) {
  const t = useTranslations('app.route');
  const markers: MapMarker[] = [];
  if (located(departure)) {
    markers.push({
      id: 'departure',
      latitude: departure.latitude,
      longitude: departure.longitude,
      label: `${t('departure')} · ${departure.title}`,
      tone: 'done',
    });
  }
  if (located(arrival)) {
    markers.push({
      id: 'arrival',
      latitude: arrival.latitude,
      longitude: arrival.longitude,
      label: `${t('arrival')} · ${arrival.title}`,
      tone: 'stop',
      areaRadiusM: arrival.areaRadiusM,
    });
  }
  const path: [number, number][] | undefined =
    located(departure) && located(arrival) && !arrival.areaRadiusM
      ? [
          [departure.latitude, departure.longitude],
          [arrival.latitude, arrival.longitude],
        ]
      : undefined;
  const missing =
    (departure && !located(departure)) || (arrival && !located(arrival)) ? notLocatedHint : null;

  return (
    <div className="space-y-3">
      <div className="grid items-stretch gap-3 sm:grid-cols-[1fr_auto_1fr]">
        <PointCard
          icon={Warehouse}
          heading={t('departure')}
          point={departure}
          empty={emptyDeparture ?? t('notSet')}
          tone="departure"
        />
        <ArrowRight
          className="mx-auto hidden h-5 w-5 self-center text-muted-foreground sm:block"
          aria-hidden="true"
        />
        <PointCard
          icon={Flag}
          heading={t('arrival')}
          point={arrival}
          empty={emptyArrival ?? t('notSet')}
          tone="arrival"
        />
      </div>
      {markers.length > 0 && (
        <MapView markers={markers} path={path} className={cn('h-64', mapClassName)} />
      )}
      {missing && <p className="text-xs text-muted-foreground">{missing}</p>}
    </div>
  );
}

function PointCard({
  icon: Icon,
  heading,
  point,
  empty,
  tone,
}: {
  icon: React.ComponentType<{ className?: string }>;
  heading: string;
  point: RoutePoint | null;
  empty: string;
  tone: 'departure' | 'arrival';
}) {
  return (
    <div className="flex gap-3 rounded-lg border bg-background/60 p-3 text-sm">
      <span
        className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
          tone === 'departure' ? 'bg-success/15 text-success' : 'bg-brand/15 text-brand'
        )}
      >
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {heading}
          {point && ` · ${point.kind}`}
        </p>
        {point ? (
          <>
            <p className="font-medium">{point.title}</p>
            {point.lines.map(l => (
              <p key={l} className="text-muted-foreground">
                {l}
              </p>
            ))}
          </>
        ) : (
          <p className="text-muted-foreground">{empty}</p>
        )}
      </div>
    </div>
  );
}

/** "12 rue X", "75010 Paris · FR" from an address-like object. */
export function addressLines(a: {
  addressLine1?: string | null;
  addressLine2?: string | null;
  postalCode?: string | null;
  city?: string | null;
  countryCode?: string | null;
}): string[] {
  const town = [a.postalCode, a.city].filter(Boolean).join(' ');
  return [
    a.addressLine1,
    a.addressLine2,
    [town, a.countryCode].filter(Boolean).join(' · '),
  ].filter((l): l is string => !!l);
}
