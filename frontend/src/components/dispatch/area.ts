type LatLng = [number, number];

/**
 * Where the work is: the points within 50 km of the median point. A single
 * misplaced address (another city) must not zoom the whole board out.
 */
export function mainArea(points: LatLng[]): LatLng[] {
  if (points.length < 3) return points;
  const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const lat = median(points.map(p => p[0]));
  const lng = median(points.map(p => p[1]));
  const kept = points.filter(([a, b]) => {
    const dy = (a - lat) * 111.32;
    const dx = (b - lng) * 111.32 * Math.cos((lat * Math.PI) / 180);
    return Math.hypot(dx, dy) <= 50;
  });
  return kept.length > 0 ? kept : points;
}
