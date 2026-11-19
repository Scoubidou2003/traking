'use client';

import dynamic from 'next/dynamic';
import { Component, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { MapPinOff } from 'lucide-react';
import { getMapTileConfig } from '@/lib/env';
import type { MapMarker } from './LeafletMap';
import { cn } from '@/lib/utils';

export type { MapMarker };

// Leaflet touches `window` at import time: load it on the client only.
const LeafletMap = dynamic(() => import('./LeafletMap'), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-muted" />,
});

class MapErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * Map with explicit empty / failure states: never an empty grey map when there
 * is nothing to show, and a message if the map library or provider fails.
 */
export function MapView({
  markers,
  path,
  className,
  emptyMessage,
}: {
  markers: MapMarker[];
  path?: [number, number][];
  className?: string;
  emptyMessage?: string;
}) {
  const t = useTranslations('app.map');
  const tiles = getMapTileConfig();
  const box = cn('relative overflow-hidden rounded-lg border bg-muted', className);

  if (markers.length === 0 && (!path || path.length === 0)) {
    return (
      <div className={cn(box, 'flex flex-col items-center justify-center gap-2 p-6 text-center')}>
        <MapPinOff className="h-8 w-8 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">{emptyMessage ?? t('nothingToShow')}</p>
      </div>
    );
  }
  return (
    <div className={box}>
      <MapErrorBoundary
        fallback={
          <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground">
            {t('failed')}
          </div>
        }
      >
        <LeafletMap
          markers={markers}
          path={path}
          tileUrl={tiles.url}
          attribution={tiles.attribution}
          className="h-full w-full"
        />
      </MapErrorBoundary>
    </div>
  );
}
