'use client';

import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo, useRef } from 'react';
import {
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import { vehicleIcon } from './vehicleIcon';

export interface SimStop {
  id: string;
  sequence: number;
  latitude: number;
  longitude: number;
  label: string;
  done: boolean;
}

function ClickToDrive({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: e => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

function Follow({ position, follow }: { position: [number, number]; follow: boolean }) {
  const map = useMap();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      map.setView(position, 15);
      first.current = false;
    } else if (follow) {
      map.panTo(position, { animate: true, duration: 0.25 });
    }
  }, [map, position, follow]);
  return null;
}

/** Map of the GPS simulator: vehicle, its trail, the road ahead and the tour stops. */
export default function SimulatorMap({
  position,
  heading,
  moving,
  trail,
  stops,
  route,
  follow,
  onPick,
  tileUrl,
  attribution,
  className,
}: {
  position: [number, number];
  heading: number;
  moving: boolean;
  trail: [number, number][];
  stops: SimStop[];
  /** Road route still ahead of the vehicle. */
  route: [number, number][];
  follow: boolean;
  onPick: (lat: number, lng: number) => void;
  tileUrl: string;
  attribution: string;
  className?: string;
}) {
  // Rebuild the icon only when the rounded heading changes, not on every tick.
  const roundedHeading = Math.round(heading);
  const icon = useMemo(() => vehicleIcon(roundedHeading, moving), [roundedHeading, moving]);

  return (
    <MapContainer center={position} zoom={15} className={className} scrollWheelZoom>
      <TileLayer url={tileUrl} attribution={attribution} />
      <ClickToDrive onPick={onPick} />
      <Follow position={position} follow={follow} />
      {trail.length > 1 && (
        <Polyline positions={trail} pathOptions={{ color: '#14a38b', weight: 4, opacity: 0.8 }} />
      )}
      {route.length > 1 && (
        <Polyline
          positions={route}
          pathOptions={{ color: '#162a45', weight: 4, dashArray: '8 8', opacity: 0.6 }}
        />
      )}
      {stops.map(s => (
        <CircleMarker
          key={s.id}
          center={[s.latitude, s.longitude]}
          radius={8}
          pathOptions={{
            color: s.done ? '#2f8a57' : '#162a45',
            fillColor: s.done ? '#2f8a57' : '#ffffff',
            fillOpacity: 0.95,
            weight: 3,
          }}
          bubblingMouseEvents={false}
          eventHandlers={{ click: () => onPick(s.latitude, s.longitude) }}
        >
          <Tooltip direction="top" offset={[0, -8]} permanent={!s.done}>
            {s.sequence}. {s.label}
          </Tooltip>
        </CircleMarker>
      ))}
      <Marker position={position} icon={icon} keyboard={false} />
    </MapContainer>
  );
}
