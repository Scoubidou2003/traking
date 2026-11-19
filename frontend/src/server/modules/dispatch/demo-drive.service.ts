import { Injectable } from '@/server/core/nest';
import { Cron, CronExpression } from '@/server/core/cron';
import { kv } from '@/server/core/kv';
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
/**
 * Demo mode: drives a tour automatically, one simulated second per tick.
 *
 * NestJS kept the drives in memory and ticked them with a 1-second timer. On
 * serverless there is no long-running process: the drives live in the shared
 * store (server/core/kv) and a bounded runner ticks them every second — for
 * ~55 s per run, started when a demo is launched and every minute by cron
 * (`demo-drive`), one runner at a time (lock). The motion model (`step`) is
 * the backend's, unchanged.
 */
const DRIVES_INDEX = 'demo-drive:tours';
const driveKey = (tourId: string) => `demo-drive:${tourId}`;
const RUNNER_LOCK = 'demo-drive:runner';
/** One runner pass: a minute-scheduled cron re-starts it before the next minute. */
export const DEMO_RUN_MS = 55_000;

@Injectable()
export class DemoDriveService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly locations: LocationsService,
    private readonly routing: RoutingService,
    private readonly logger: LoggerService
  ) {}

  async start(tenantId: string, tourId: string, start: LatLng | null, cruiseKmh: number) {
    const current = await kv().get<Drive>(driveKey(tourId));
    if (current) {
      current.cruise = cruiseKmh / 3.6;
      await kv().set(driveKey(tourId), current);
      return;
    }
    const drive: Drive = {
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
    };
    await kv().set(driveKey(tourId), drive);
    await kv().addMember(DRIVES_INDEX, tourId);
  }

  async stop(tourId: string) {
    await kv().del(driveKey(tourId));
    await kv().removeMember(DRIVES_INDEX, tourId);
  }

  async status(tourId: string) {
    const d = await kv().get<Drive>(driveKey(tourId));
    return d
      ? {
          running: true,
          cruiseKmh: Math.round(d.cruise * 3.6),
          targetShipmentId: d.target,
        }
      : { running: false, cruiseKmh: null, targetShipmentId: null };
  }

  /** Every minute: keeps the active drives moving (no-op when there is none). */
  @Cron(CronExpression.EVERY_MINUTE, { name: 'demo-drive' })
  async cronRun(): Promise<void> {
    await this.runFor(DEMO_RUN_MS);
  }

  /**
   * Ticks the active drives every second for `durationMs`, or until none is
   * left. Only one runner at a time across instances.
   */
  async runFor(durationMs: number): Promise<void> {
    const runner = `${process.pid}-${Math.random()}`;
    if (!(await kv().setIfAbsent(RUNNER_LOCK, runner, durationMs + 10_000))) return;
    const deadline = Date.now() + durationMs;
    try {
      while (Date.now() < deadline) {
        const started = Date.now();
        const active = await this.tick();
        if (active === 0) break;
        await new Promise(resolve =>
          setTimeout(resolve, Math.max(0, TICK_MS - (Date.now() - started)))
        );
      }
    } finally {
      if ((await kv().get<string>(RUNNER_LOCK)) === runner) await kv().del(RUNNER_LOCK);
    }
  }

  /** One tick of every active drive; returns how many are still active. */
  private async tick(): Promise<number> {
    let active = 0;
    for (const tourId of await kv().members(DRIVES_INDEX)) {
      const d = await kv().get<Drive>(driveKey(tourId));
      if (!d) {
        await kv().removeMember(DRIVES_INDEX, tourId);
        continue;
      }
      try {
        const done = await this.step(d);
        if (done) {
          await this.stop(tourId);
          continue;
        }
        // Stopped while this tick was computing: do not bring it back.
        if (await kv().get<Drive>(driveKey(tourId))) {
          await kv().set(driveKey(tourId), d);
          active++;
        }
      } catch (err) {
        this.logger.warn(
          `Demo drive of tour ${d.tourId} stopped: ${(err as Error).message}`,
          'DemoDriveService'
        );
        await this.stop(tourId);
      }
    }
    return active;
  }

  /** Advances one drive by one tick; true when the drive is over. */
  private async step(d: Drive): Promise<boolean> {
    const now = Date.now();
    if (d.routing || now < d.dwellUntil) return false;

    if (!d.path) {
      const tour = await this.prisma.tour.findFirst({
        where: { id: d.tourId, tenantId: d.tenantId },
        select: { status: true },
      });
      if (!tour || tour.status !== TourStatus.IN_PROGRESS) return true;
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
      if (!next) return true; // every stop reached
      const to: LatLng = [next.shipment.recipient.latitude!, next.shipment.recipient.longitude!];
      // Already standing there (e.g. the demo was relaunched at a door): do not
      // walk away and come back, go on to the next stop after the usual pause.
      if (d.pos && distanceM(d.pos, to) <= AT_DOOR_RADIUS_M) {
        d.arrived.push(next.shipmentId);
        d.dwellUntil = now + DWELL_MS;
        return false;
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
      return false;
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
    return false;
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
