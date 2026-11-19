import L from 'leaflet';

/** Top-down vehicle arrow rotated to its heading (0° = north). Leaflet only. */
export function vehicleIcon(heading: number, moving: boolean, color = '#0e7c6b') {
  return L.divIcon({
    className: '',
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    html: `<div style="width:40px;height:40px;transform:rotate(${Math.round(heading)}deg)">
      <svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">
        <circle cx="20" cy="20" r="17" fill="${color}" fill-opacity="${moving ? 0.25 : 0.12}"/>
        <path d="M20 5 L31 32 L20 26 L9 32 Z" fill="${color}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>
      </svg></div>`,
  });
}
