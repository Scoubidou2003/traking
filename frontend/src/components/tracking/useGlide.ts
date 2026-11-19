'use client';

import { useEffect, useRef, useState } from 'react';
import { along, bearing, cumulative, distanceM, type LatLng } from '@/lib/logistics/geo';

const FRAME_MS = 50;
/** Beyond this, the gap is not animated (tab asleep, long network outage). */
const MAX_GLIDE_M = 2_000;

/**
 * Smooth "live" movement between two polls: instead of jumping every few
 * seconds, the vehicle glides along the newly received part of its trail
 * (which follows the roads), so it looks continuous with a short delay.
 */
export function useGlide(trail: LatLng[] | undefined, durationMs: number) {
  const shown = useRef<LatLng | null>(null);
  const [state, setState] = useState<{ point: LatLng; heading: number; trail: LatLng[] } | null>(
    null
  );

  useEffect(() => {
    if (!trail || trail.length === 0) return;
    const last = trail[trail.length - 1];
    const from = shown.current;

    // Where are we on the new trail? Closest recent point to what is displayed.
    let idx = trail.length - 1;
    if (from) {
      let best = Infinity;
      for (let i = trail.length - 1; i >= Math.max(0, trail.length - 200); i--) {
        const d = distanceM(trail[i], from);
        if (d < best) {
          best = d;
          idx = i;
        }
      }
    }
    const path: LatLng[] = from ? [from, ...trail.slice(idx + 1)] : [last];
    const cum = cumulative(path);
    const total = cum[cum.length - 1];
    const base = trail.slice(0, idx + 1);
    const startedAt = Date.now();
    const glide = total > 0.5 && total < MAX_GLIDE_M;

    const tick = () => {
      const f = glide ? Math.min(1, (Date.now() - startedAt) / durationMs) : 1;
      const at = glide ? along(path, cum, total * f) : null;
      const point = at ? at.point : last;
      const heading =
        at?.heading ??
        (trail.length > 1 ? bearing(trail[trail.length - 2], last) : (state?.heading ?? 0));
      shown.current = point;
      const passed = at ? path.slice(1, at.index) : path.slice(1);
      setState({ point, heading, trail: [...base, ...passed, point] });
      return f >= 1;
    };
    const id = window.setInterval(() => {
      if (tick()) window.clearInterval(id);
    }, FRAME_MS);
    return () => window.clearInterval(id);
    // `state` is only read as a fallback heading; re-running on it would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trail, durationMs]);

  return state;
}
