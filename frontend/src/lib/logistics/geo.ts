/** Small planar geometry helpers — accurate enough at city scale. */
export type LatLng = [number, number];

const M_PER_DEG = 111_320;
const rad = (d: number) => (d * Math.PI) / 180;

export function distanceM(a: LatLng, b: LatLng) {
  const dy = (b[0] - a[0]) * M_PER_DEG;
  const dx = (b[1] - a[1]) * M_PER_DEG * Math.cos(rad(a[0]));
  return Math.hypot(dx, dy);
}

/** Compass bearing from a to b, in degrees (0 = north, 90 = east). */
export function bearing(a: LatLng, b: LatLng) {
  const dy = b[0] - a[0];
  const dx = (b[1] - a[1]) * Math.cos(rad(a[0]));
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}

/** Shortest signed turn from one heading to another (-180..180). */
export function turnAngle(from: number, to: number) {
  return ((to - from + 540) % 360) - 180;
}

export function interpolate(a: LatLng, b: LatLng, f: number): LatLng {
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

/** Cumulative distance at each vertex of a polyline. */
export function cumulative(path: LatLng[]) {
  const acc = [0];
  for (let i = 1; i < path.length; i++) acc.push(acc[i - 1] + distanceM(path[i - 1], path[i]));
  return acc;
}

/**
 * Point `metres` along a polyline, with the heading of that segment and the
 * index of the vertex reached. `cum` is `cumulative(path)`.
 */
export function along(path: LatLng[], cum: number[], metres: number) {
  const total = cum[cum.length - 1] ?? 0;
  const m = Math.max(0, Math.min(total, metres));
  let i = 1;
  while (i < path.length - 1 && cum[i] < m) i++;
  const segment = cum[i] - cum[i - 1] || 1;
  const f = Math.max(0, Math.min(1, (m - cum[i - 1]) / segment));
  const a = path[Math.max(0, i - 1)];
  const b = path[Math.min(path.length - 1, i)];
  return { point: interpolate(a, b, f), heading: bearing(a, b), index: i };
}
