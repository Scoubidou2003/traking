import { Injectable } from '@/server/core/nest';
import { ConfigService } from '@/server/config';
import { LoggerService } from '@/server/logging/logger';
import { RoutingService } from '@/server/modules/locations/routing.service';
import { distanceMeters } from '@/server/modules/locations/location-filter';

export type LatLng = [number, number];

/** Two fixes further apart than this are joined by the road, not a straight line. */
export const ROAD_GAP_M = 50;
/** A road path longer than this (× straight distance + slack) is a guess too far. */
const MAX_DETOUR_RATIO = 1.6;
const DETOUR_SLACK_M = 80;
const CACHE_MAX = 4_000;
const CACHE_TTL_MS = 60 * 60_000;
/** A failed lookup is retried after this. */
const FAILURE_TTL_MS = 2 * 60_000;
const MAX_IN_FLIGHT = 4;

const point = ([latitude, longitude]: LatLng) => ({ latitude, longitude });
const key = (a: LatLng, b: LatLng) =>
  `${a[0].toFixed(6)},${a[1].toFixed(6)};${b[0].toFixed(6)},${b[1].toFixed(6)}`;

/**
 * GPS trails drawn on the maps. A phone in a pocket, a tab put to sleep or a
 * tunnel leave gaps between fixes; drawn as straight lines they cross houses.
 * Gaps longer than ROAD_GAP_M are replaced by the road path between the two
 * fixes (OSRM), unless that path is a long detour (then the straight segment
 * is honest: we do not know where the courier went).
 *
 * Never slows a response down: a missing road segment is looked up in the
 * background and drawn from the next refresh on (the maps poll every few s).
 */
@Injectable()
export class TrailService {
  private readonly cache = new Map<string, { at: number; path: LatLng[] | null }>();
  private readonly inFlight = new Set<string>();

  constructor(
    private readonly routing: RoutingService,
    private readonly config: ConfigService,
    private readonly logger: LoggerService
  ) {}

  /** Off in tests (no network) and when ROUTING_SNAP_TRAILS=false. */
  private get enabled(): boolean {
    if (process.env.NODE_ENV === 'test') return false;
    return this.config.get<string>('ROUTING_SNAP_TRAILS') !== 'false';
  }

  /** The trail with its long gaps following the roads (when already known). */
  onRoads(trail: LatLng[]): LatLng[] {
    if (!this.enabled || trail.length < 2) return trail;
    const out: LatLng[] = [trail[0]];
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1];
      const b = trail[i];
      const gap = distanceMeters(point(a), point(b));
      if (gap > ROAD_GAP_M) {
        const road = this.lookup(a, b, gap);
        if (road) out.push(...road.slice(1, -1));
      }
      out.push(b);
    }
    return out;
  }

  private lookup(a: LatLng, b: LatLng, gap: number): LatLng[] | null {
    const k = key(a, b);
    const hit = this.cache.get(k);
    const ttl = hit?.path ? CACHE_TTL_MS : FAILURE_TTL_MS;
    if (hit && Date.now() - hit.at < ttl) return hit.path;
    if (!this.inFlight.has(k) && this.inFlight.size < MAX_IN_FLIGHT) {
      this.inFlight.add(k);
      void this.fill(k, a, b, gap).finally(() => this.inFlight.delete(k));
    }
    return null;
  }

  private async fill(k: string, a: LatLng, b: LatLng, gap: number) {
    let path: LatLng[] | null = null;
    try {
      const route = await this.routing.route([a, b]);
      const plausible = route.distanceM <= gap * MAX_DETOUR_RATIO + DETOUR_SLACK_M;
      if (plausible && route.path.length > 1) path = [a, ...route.path, b];
    } catch (err) {
      this.logger.debug(
        `Road lookup for a trail gap failed: ${(err as Error).message}`,
        'TrailService'
      );
    }
    if (this.cache.size >= CACHE_MAX) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(k, { at: Date.now(), path });
  }
}
