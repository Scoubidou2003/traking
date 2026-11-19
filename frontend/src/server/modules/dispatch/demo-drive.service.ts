import { Injectable, OnModuleDestroy, OnModuleInit } from '@/server/core/nest';
import { TourStatus, TourStopStatus } from '@prisma/client';
import { PrismaService } from '@/server/db/prisma';
import { LoggerService } from '@/server/logging/logger';
import { LocationsService } from '@/server/modules/locations/locations.service';
import { RoutingService } from '@/server/modules/locations/routing.service';
import { AT_DOOR_RADIUS_M } from '@/server/modules/locations/arrival';
import {
  along,
  bearing,
  cumulative,
  distanceM,
  turnAngle,
  type LatLng,
} from '@/server/modules/dispatch/geo';

const TICK_MS = 1_000;
/** A fix every 2 s, like a phone in a moving vehicle. */
const SEND_EVERY_MS = 2_000;
const ACCEL = 2.2; // m/s²
const BRAKE = 4; // m/s²
const CORNER_SPEED = 4.2; // ≈ 15 km/h through sharp corners
const CORNER_LOOKAHEAD_M = 70;
const SHARP_TURN_DEG = 35;
/** Time spent at each stop (hand-over), then on to the next one. */
const DWELL_MS = 20_000;
/** On foot between the parked vehicle and the door (pedestrian streets, courtyards). */
const WALK_SPEED = 1.4; // m/s
const WALK_MIN_M = 15;

interface Drive {
  tenantId: string;
  tourId: string;
  cruise: number;
  pos: LatLng | null;
  heading: number;
  speed: number;
  path: LatLng[] | null;
  cum: number[];
  turns: number[];
  travelled: number;
  /** The part of the path driven; before and after it the courier walks. */
  driveFrom: number;
  driveTo: number;
  target: string | null;
  arrived: string[];
  dwellUntil: number;
  lastSentAt: number;
  routing: boolean;
}

/**
 * DEMO ONLY — server-side GPS simulator for the dispatch board: once a tour is
 * launched in demo mode, a virtual vehicle drives it stop after stop along the
 * road network (OSRM), pausing at each address. Fixes go through
 * LocationsService (same filter, `source = simulator`), so the live map and
 * the recipients' tracking pages move as with a real phone — even with no
 * browser open. State is in memory: a restart stops the drives.
 */
@Injectable()
export class DemoDriveService implements OnModuleInit, OnModuleDestroy {
  private readonly drives = new Map<string, Drive>();
  private timer: NodeJS.Timeout | null = null;
  private ticking = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly locations: LocationsService,
    private readonly routing: RoutingService,
    private readonly logger: LoggerService
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.drives.clear();
  }

  start(tenantId: string, tourId: string, start: LatLng | null, cruiseKmh: number) {
    const current = this.drives.get(tourId);
    if (current) {
      current.cruise = cruiseKmh / 3.6;
      return;
    }
    this.drives.set(tourId, {
      tenantId,
      tourId,
      cruise: cruiseKmh / 3.6,
      pos: start,
      heading: 0,
      speed: 0,
      path: null,
      cum: [],
      turns: [],
      travelled: 0,
      driveFrom: 0,
      driveTo: 0,
      target: null,
      arrived: [],
      dwellUntil: 0,
      lastSentAt: 0,
      routing: false,
    });
  }

  stop(tourId: string) {
    this.drives.delete(tourId);
  }

  status(tourId: string) {
    const d = this.drives.get(tourId);
    return d
      ? {
          running: true,
          cruiseKmh: Math.round(d.cruise * 3.6),
          targetShipmentId: d.target,
        }
      : { running: false, cruiseKmh: null, targetShipmentId: null };
  }

  private async tick() {
    if (this.ticking) return;
    this.ticking = true;
    try {
      for (const d of [...this.drives.values()]) {
        try {
          await this.step(d);
        } catch (err) {
          this.logger.warn(
            `Demo drive of tour ${d.tourId} stopped: ${(err as Error).message}`,
            'DemoDriveService'
          );
          this.drives.delete(d.tourId);
        }
      }
    } finally {
      this.ticking = false;
    }
  }

  private async step(d: Drive) {
    const now = Date.now();
    if (d.routing || now < d.dwellUntil) return;

    if (!d.path) {
      const tour = await this.prisma.tour.findFirst({
        where: { id: d.tourId, tenantId: d.tenantId },
        select: { status: true },
      });
      if (!tour || tour.status !== TourStatus.IN_PROGRESS) {
        this.drives.delete(d.tourId);
        return;
      }
      const next = await this.prisma.tourStop.findFirst({
        where: {
          tourId: d.tourId,
          status: TourStopStatus.PENDING,
          shipmentId: { notIn: d.arrived },
          shipment: { recipient: { latitude: { not: null }, longitude: { not: null } } },
        },
        orderBy: { sequence: 'asc' },
        select: {
          shipmentId: true,
          shipment: { select: { recipient: { select: { latitude: true, longitude: true } } } },
        },
      });
      if (!next) {
        this.drives.delete(d.tourId); // every stop reached
        return;
      }
      const to: LatLng = [next.shipment.recipient.latitude!, next.shipment.recipient.longitude!];
      // Already standing there (e.g. the demo was relaunched at a door): do not
      // walk away and come back, go on to the next stop after the usual pause.
      if (d.pos && distanceM(d.pos, to) <= AT_DOOR_RADIUS_M) {
        d.arrived.push(next.shipmentId);
        d.dwellUntil = now + DWELL_MS;
        return;
      }
      // No known position: appear on a road a few hundred metres before the first stop.
      const from: LatLng = d.pos ?? [to[0] - 0.006, to[1] - 0.008];
      d.routing = true;
      try {
        const route = await this.routing.route([from, to]);
        const road = route.path.length > 1 ? route.path : [from, to];
        // The router stops at the nearest drivable point: walk from the door to
        // the vehicle, drive, then walk from where it is parked to the door.
        const walkIn = distanceM(from, road[0]) > WALK_MIN_M ? [from] : [];
        const walkOut = distanceM(road[road.length - 1], to) > WALK_MIN_M ? [to] : [];
        d.path = [...walkIn, ...road, ...walkOut];
        d.cum = cumulative(d.path);
        d.driveFrom = d.cum[walkIn.length];
        d.driveTo = d.cum[walkIn.length + road.length - 1];
        d.turns = d.path.map((p, i) =>
          i === 0 || i === d.path!.length - 1
            ? 0
            : Math.abs(turnAngle(bearing(d.path![i - 1], p), bearing(p, d.path![i + 1])))
        );
        d.travelled = 0;
        d.target = next.shipmentId;
        d.pos = d.path[0];
      } finally {
        d.routing = false;
      }
      return;
    }

    const dt = TICK_MS / 1000;
    const total = d.cum[d.cum.length - 1];
    const walking = d.travelled < d.driveFrom || d.travelled >= d.driveTo;
    if (walking) {
      d.speed = WALK_SPEED;
    } else {
      const wanted = this.speedLimit(d);
      const rate = wanted > d.speed ? ACCEL : BRAKE;
      d.speed += Math.max(-rate * dt, Math.min(rate * dt, wanted - d.speed));
    }
    d.travelled = Math.min(total, d.travelled + d.speed * dt);
    const at = along(d.path, d.cum, d.travelled);
    d.pos = at.point;
    d.heading = at.heading;

    const arrived = total - d.travelled < 1;
    if (arrived) {
      if (d.target) d.arrived.push(d.target);
      d.path = null;
      d.target = null;
      d.speed = 0;
      d.dwellUntil = now + DWELL_MS;
    }
    if (arrived || now - d.lastSentAt >= SEND_EVERY_MS) {
      d.lastSentAt = now;
      await this.locations.ingestSimulated(d.tenantId, d.tourId, {
        latitude: d.pos[0],
        longitude: d.pos[1],
        speedMps: Math.min(60, d.speed),
        heading: Math.round(d.heading) % 360,
      });
    }
  }

  /** Cruise speed, reduced before sharp corners and when parking. */
  private speedLimit(d: Drive) {
    let limit = Math.min(d.cruise, Math.max(1.5, (d.driveTo - d.travelled) / 2.5));
    for (let i = 1; i < d.path!.length - 1; i++) {
      const ahead = d.cum[i] - d.travelled;
      if (ahead < 0) continue;
      if (ahead > CORNER_LOOKAHEAD_M) break;
      if (d.turns[i] > SHARP_TURN_DEG) {
        limit = Math.min(limit, Math.sqrt(CORNER_SPEED ** 2 + 2 * BRAKE * 0.6 * ahead));
      }
    }
    return limit;
  }
}
