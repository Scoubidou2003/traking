import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BusinessRuleException } from '../../common/exceptions/custom-exceptions';
import { t } from '../../common/i18n/translate.util';
import { LoggerService } from '../../common/logging/logger.service';

export interface RoadRoute {
  distanceM: number;
  durationS: number;
  /** [latitude, longitude] points following the road network. */
  path: [number, number][];
}

const DEFAULT_ROUTING_URL = 'https://router.project-osrm.org';
const TIMEOUT_MS = 8_000;
const CACHE_TTL_MS = 10 * 60_000;
const CACHE_MAX = 300;

/**
 * Road routing through an OSRM server (OpenStreetMap data). Only coordinates
 * are sent — no name, address or parcel data. The public demo server has a
 * fair-use policy: point ROUTING_URL at a self-hosted OSRM for real volumes.
 */
@Injectable()
export class RoutingService {
  private readonly cache = new Map<string, { at: number; value: RoadRoute }>();

  constructor(
    private readonly config: ConfigService,
    private readonly logger: LoggerService,
  ) {}

  async route(waypoints: [number, number][]): Promise<RoadRoute> {
    const coords = this.coords(waypoints);
    const hit = this.cache.get(coords);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;
    const url = `${this.base()}/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=false`;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      const body = (await res.json()) as {
        code?: string;
        routes?: { distance: number; duration: number; geometry: { coordinates: number[][] } }[];
      };
      const best = body.routes?.[0];
      if (!res.ok || body.code !== 'Ok' || !best) throw new Error(`OSRM answered ${body.code}`);
      const value: RoadRoute = {
        distanceM: Math.round(best.distance),
        durationS: Math.round(best.duration),
        path: best.geometry.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]),
      };
      if (this.cache.size >= CACHE_MAX) this.cache.delete(this.cache.keys().next().value!);
      this.cache.set(coords, { at: Date.now(), value });
      return value;
    } catch (err) {
      throw this.unavailable(err);
    }
  }

  /**
   * Best visiting order (OSRM "trip", open-ended, starting at the first point).
   * Returns the input indexes in visiting order, first point included.
   */
  async bestOrder(points: [number, number][]): Promise<number[]> {
    if (points.length < 3) return points.map((_, i) => i);
    const url =
      `${this.base()}/trip/v1/driving/${this.coords(points)}` +
      '?source=first&roundtrip=false&destination=any&overview=false';
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      const body = (await res.json()) as {
        code?: string;
        waypoints?: { waypoint_index: number }[];
      };
      if (!res.ok || body.code !== 'Ok' || body.waypoints?.length !== points.length) {
        throw new Error(`OSRM answered ${body.code}`);
      }
      return body.waypoints
        .map((w, input) => ({ input, rank: w.waypoint_index }))
        .sort((a, b) => a.rank - b.rank)
        .map((w) => w.input);
    } catch (err) {
      throw this.unavailable(err);
    }
  }

  private base() {
    return (this.config.get<string>('ROUTING_URL') || DEFAULT_ROUTING_URL).replace(/\/$/, '');
  }

  private coords(points: [number, number][]) {
    return points.map(([lat, lng]) => `${lng.toFixed(5)},${lat.toFixed(5)}`).join(';');
  }

  private unavailable(err: unknown) {
    this.logger.warn(`Road routing failed: ${(err as Error).message}`, 'RoutingService');
    return new BusinessRuleException(
      t('logistics.locations.routingUnavailable', 'No road route could be computed right now'),
      'ROUTING_UNAVAILABLE',
      HttpStatus.BAD_GATEWAY,
    );
  }
}
