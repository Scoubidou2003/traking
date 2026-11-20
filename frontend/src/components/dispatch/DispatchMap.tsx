'use client';

import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo, useRef } from 'react';
import {
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import L from 'leaflet';
import { vehicleIcon } from '@/components/map/vehicleIcon';
import { useGlide } from '@/components/tracking/useGlide';
import { mainArea } from './area';

type LatLng = [number, number];

export interface MapParcel {
  id: string;
  at: LatLng;
  label: string;
  selected: boolean;
}

export interface MapStop {
  shipmentId: string;
  at: LatLng;
  number: number;
  label: string;
  state: 'pending' | 'arrived' | 'delivered' | 'failed';
}

export interface MapTour {
  key: string;
  color: string;
  stops: MapStop[];
  route: LatLng[];
  /** `trail`: recent path along the roads, oldest first, ending at `at`. */
  vehicle: { at: LatLng; heading: number | null; trail?: LatLng[]; label: string } | null;
  /** Another courier is in focus: draw this tour faded. */
  dimmed?: boolean;
}

const STATE_FILL: Record<MapStop['state'], string> = {
  pending: '#ffffff',
  arrived: '#f59e0b',
  delivered: '#2f8a57',
  failed: '#dc2626',
};

function stopIcon(number: number, color: string, state: MapStop['state']) {
  const fill = STATE_FILL[state];
  const text = state === 'pending' ? color : '#ffffff';
  return L.divIcon({
    className: '',
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    html: `<div style="width:26px;height:26px;border-radius:9999px;background:${fill};border:3px solid ${color};color:${text};font:600 11px/20px system-ui;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,.3)">${number}</div>`,
  });
}

function parcelIcon(selected: boolean) {
  const size = selected ? 30 : 24;
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="width:${size}px;height:${size}px;border-radius:7px;background:${selected ? '#162a45' : '#64748b'};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center">
      <svg viewBox="0 0 24 24" width="${size - 10}" height="${size - 10}" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/></svg></div>`,
  });
}

/** Departure agency of the parcel being created. */
const DEPARTURE_ICON = L.divIcon({
  className: '',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
  html: `<div style="width:28px;height:28px;border-radius:9999px;background:#2f8a57;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21V8l9-5 9 5v13"/><path d="M7 21v-8h10v8"/></svg></div>`,
});

const DRAFT_ICON = L.divIcon({
  className: '',
  iconSize: [30, 40],
  iconAnchor: [15, 38],
  html: `<svg viewBox="0 0 30 40" width="30" height="40"><path d="M15 39C15 39 28 24 28 14A13 13 0 0 0 2 14C2 24 15 39 15 39Z" fill="#dc2626" stroke="#fff" stroke-width="2"/><circle cx="15" cy="14" r="5" fill="#fff"/></svg>`,
});

function Vehicle({
  v,
  color,
  glideMs,
  interactive,
}: {
  v: NonNullable<MapTour['vehicle']>;
  color: string;
  glideMs: number;
  interactive: boolean;
}) {
  // Glides along the path actually driven (it follows the streets), never in a
  // straight line between two refreshes.
  const trail = useMemo<LatLng[]>(
    () => (v.trail && v.trail.length > 0 ? v.trail : [v.at]),
    [v.trail, v.at]
  );
  const glide = useGlide(trail, glideMs);
  const at = glide?.point ?? v.at;
  const step = Math.round((glide?.heading ?? v.heading ?? 0) / 5) * 5;
  const icon = useMemo(() => vehicleIcon(step, true, color), [step, color]);
  return (
    <Marker
      position={at}
      icon={icon}
      keyboard={false}
      zIndexOffset={1000}
      interactive={interactive}
    >
      <Tooltip direction="top" offset={[0, -16]}>
        {v.label}
      </Tooltip>
    </Marker>
  );
}

function FitOnce({ points }: { points: LatLng[] }) {
  const map = useMap();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || points.length === 0) return;
    done.current = true;
    const area = mainArea(points);
    if (area.length === 1) map.setView(area[0], 14);
    else map.fitBounds(area, { padding: [40, 40], maxZoom: 15 });
  }, [map, points]);
  return null;
}

function Clicks({ onClick }: { onClick: (at: LatLng) => void }) {
  useMapEvents({ click: e => onClick([e.latlng.lat, e.latlng.lng]) });
  return null;
}

/** Frames a set of points on demand (a courier's tour, everything…). */
function FitTo({ request }: { request: { points: LatLng[]; nonce: number } | null }) {
  const map = useMap();
  useEffect(() => {
    if (!request || request.points.length === 0) return;
    if (request.points.length === 1) map.flyTo(request.points[0], 15, { duration: 0.6 });
    else map.flyToBounds(request.points, { padding: [50, 50], maxZoom: 15, duration: 0.6 });
  }, [map, request]);
  return null;
}

/** Crosshair cursor while a parcel is being placed by hand. */
function Cursor({ placing }: { placing: boolean }) {
  const map = useMap();
  useEffect(() => {
    map.getContainer().style.cursor = placing ? 'crosshair' : '';
  }, [map, placing]);
  return null;
}

/** Recentre on demand (e.g. a suggestion was picked in the form). */
function FlyTo({ target }: { target: LatLng | null }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo(target, Math.max(map.getZoom(), 15), { duration: 0.6 });
  }, [map, target]);
  return null;
}

export default function DispatchMap({
  parcels,
  tours,
  draft,
  departure,
  flyTo,
  fitRequest,
  placing,
  glideMs,
  onParcelClick,
  onStopClick,
  onMapClick,
  onDraftMove,
  tileUrl,
  attribution,
  fallbackCenter,
  className,
}: {
  parcels: MapParcel[];
  tours: MapTour[];
  draft: LatLng | null;
  /** Departure of the parcel being created, with the line to its arrival pin. */
  departure?: { at: LatLng; label: string } | null;
  flyTo: LatLng | null;
  fitRequest: { points: LatLng[]; nonce: number } | null;
  placing: boolean;
  glideMs: number;
  onParcelClick: (id: string) => void;
  onStopClick: (shipmentId: string) => void;
  onMapClick: (at: LatLng) => void;
  onDraftMove: (at: LatLng) => void;
  tileUrl: string;
  attribution: string;
  fallbackCenter: LatLng;
  className?: string;
}) {
  const points = useMemo<LatLng[]>(
    () => [
      ...parcels.map(p => p.at),
      ...tours.flatMap(t => [...t.stops.map(s => s.at), ...(t.vehicle ? [t.vehicle.at] : [])]),
    ],
    [parcels, tours]
  );

  return (
    <MapContainer center={fallbackCenter} zoom={12} className={className} scrollWheelZoom>
      <TileLayer url={tileUrl} attribution={attribution} />
      <FitOnce points={points} />
      <FlyTo target={flyTo} />
      <FitTo request={fitRequest} />
      <Cursor placing={placing} />
      <Clicks onClick={onMapClick} />
      {tours.map(t =>
        t.route.length > 1 ? (
          <Polyline
            key={`route-${t.key}`}
            positions={t.route}
            pathOptions={{
              color: t.color,
              weight: t.dimmed ? 3 : 6,
              opacity: t.dimmed ? 0.2 : 0.85,
            }}
          />
        ) : null
      )}
      {tours.flatMap(t =>
        t.stops.map(s => (
          <Marker
            key={`stop-${s.shipmentId}-${placing}`}
            interactive={!placing}
            position={s.at}
            icon={stopIcon(s.number, t.color, s.state)}
            opacity={t.dimmed ? 0.45 : 1}
            eventHandlers={{ click: () => onStopClick(s.shipmentId) }}
          >
            <Tooltip direction="top" offset={[0, -12]}>
              {s.number}. {s.label}
            </Tooltip>
          </Marker>
        ))
      )}
      {parcels.map(p => (
        <Marker
          key={`parcel-${p.id}-${placing}`}
          interactive={!placing}
          position={p.at}
          icon={parcelIcon(p.selected)}
          zIndexOffset={p.selected ? 500 : 0}
          eventHandlers={{ click: () => onParcelClick(p.id) }}
        >
          <Tooltip direction="top" offset={[0, -12]}>
            {p.label}
          </Tooltip>
        </Marker>
      ))}
      {tours.map(t =>
        t.vehicle ? (
          <Vehicle
            key={`veh-${t.key}-${placing}`}
            v={t.vehicle}
            color={t.color}
            glideMs={glideMs}
            interactive={!placing}
          />
        ) : null
      )}
      {departure && draft && (
        <Polyline
          positions={[departure.at, draft]}
          pathOptions={{ color: '#2f8a57', weight: 3, opacity: 0.8, dashArray: '8 8' }}
        />
      )}
      {departure && (
        <Marker position={departure.at} icon={DEPARTURE_ICON} zIndexOffset={1900}>
          <Tooltip direction="top" offset={[0, -14]} permanent>
            {departure.label}
          </Tooltip>
        </Marker>
      )}
      {draft && (
        <Marker
          position={draft}
          icon={DRAFT_ICON}
          draggable
          zIndexOffset={2000}
          eventHandlers={{
            dragend: e => {
              const ll = (e.target as L.Marker).getLatLng();
              onDraftMove([ll.lat, ll.lng]);
            },
          }}
        />
      )}
    </MapContainer>
  );
}
