'use client';

import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo, useRef } from 'react';
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  Tooltip,
  useMap,
} from 'react-leaflet';
import type { LatLngExpression } from 'leaflet';
import { vehicleIcon } from './vehicleIcon';

export interface MapMarker {
  id: string;
  latitude: number;
  longitude: number;
  label: string;
  /** Rendered in the popup. */
  details?: React.ReactNode;
  tone?: 'live' | 'stale' | 'stop' | 'done';
  /** Accuracy circle radius in metres (optional). */
  accuracyM?: number | null;
  /** When set, drawn as a vehicle arrow pointing this way (0° = north). */
  heading?: number | null;
  /** When set, an area of this radius (metres) instead of a point, e.g. an approximate place. */
  areaRadiusM?: number;
}

function VehicleMarker({ m }: { m: MapMarker }) {
  // Rebuild the icon only every 5°, not on every animation frame.
  const step = Math.round((m.heading ?? 0) / 5) * 5;
  const moving = m.tone !== 'stale';
  const icon = useMemo(() => vehicleIcon(step, moving), [step, moving]);
  return (
    <Marker position={[m.latitude, m.longitude]} icon={icon} keyboard={false}>
      <Tooltip direction="top" offset={[0, -16]}>
        {m.label}
      </Tooltip>
      {m.details && <Popup>{m.details}</Popup>}
    </Marker>
  );
}

const TONE: Record<NonNullable<MapMarker['tone']>, { color: string; fill: string }> = {
  live: { color: '#0e7c6b', fill: '#14a38b' },
  stale: { color: '#8a99a8', fill: '#c3ccd5' },
  stop: { color: '#162a45', fill: '#ffffff' },
  done: { color: '#2f8a57', fill: '#2f8a57' },
};

/**
 * Frames the points, then leaves the user's zoom alone on refreshes: it
 * reframes when a marker leaves the visible area (a moving courier) or when
 * the set of markers changes (e.g. a new search), not when they just move.
 */
function FitBounds({ points, markers }: { points: [number, number][]; markers: MapMarker[] }) {
  const map = useMap();
  const framedFor = useRef<string | null>(null);
  useEffect(() => {
    if (points.length === 0) return;
    const ids = markers
      .map(m => m.id)
      .sort()
      .join('|');
    const outside = markers.some(m => !map.getBounds().contains([m.latitude, m.longitude]));
    if (framedFor.current === ids && !outside) return;
    framedFor.current = ids;
    if (points.length === 1) map.setView(points[0], 14);
    else map.fitBounds(points, { padding: [40, 40], maxZoom: 15 });
  }, [map, points, markers]);
  return null;
}

/**
 * OpenStreetMap tiles need no key, so nothing secret reaches the browser. For
 * production volumes, point NEXT_PUBLIC_MAP_TILE_URL at a tile provider you
 * have an agreement with (OSM's public servers have a fair-use policy).
 */
export default function LeafletMap({
  markers,
  path,
  tileUrl,
  attribution,
  className,
}: {
  markers: MapMarker[];
  path?: [number, number][];
  tileUrl: string;
  attribution: string;
  className?: string;
}) {
  const points: [number, number][] = [
    ...markers.map(m => [m.latitude, m.longitude] as [number, number]),
    ...(path ?? []),
  ];
  const center: LatLngExpression = points[0] ?? [46.6, 2.4];

  return (
    <MapContainer
      center={center}
      zoom={points.length ? 12 : 5}
      className={className}
      scrollWheelZoom
    >
      <TileLayer url={tileUrl} attribution={attribution} />
      <FitBounds points={points} markers={markers} />
      {path && path.length > 1 && (
        <Polyline positions={path} pathOptions={{ color: '#14a38b', weight: 4, opacity: 0.8 }} />
      )}
      {markers.map(m => {
        if (m.heading != null) return <VehicleMarker key={m.id} m={m} />;
        const tone = TONE[m.tone ?? 'live'];
        if (m.areaRadiusM) {
          return (
            <Circle
              key={m.id}
              center={[m.latitude, m.longitude]}
              radius={m.areaRadiusM}
              pathOptions={{
                color: tone.color,
                fillColor: tone.color,
                fillOpacity: 0.08,
                weight: 2,
                dashArray: '6 6',
              }}
            >
              <Tooltip direction="top" sticky>
                {m.label}
              </Tooltip>
            </Circle>
          );
        }
        return (
          <CircleMarker
            key={m.id}
            center={[m.latitude, m.longitude]}
            radius={m.tone === 'stop' || m.tone === 'done' ? 7 : 10}
            pathOptions={{ color: tone.color, fillColor: tone.fill, fillOpacity: 0.95, weight: 3 }}
          >
            <Tooltip direction="top" offset={[0, -8]}>
              {m.label}
            </Tooltip>
            {m.details && <Popup>{m.details}</Popup>}
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
