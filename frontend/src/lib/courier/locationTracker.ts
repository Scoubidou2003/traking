/**
 * Browser location tracker for a tour in progress.
 *
 * Deliberately framework-free: the courier UI talks to it through a tiny
 * subscribe/getState API, so a future native app (React Native background
 * location) can provide the same contract without touching the screens.
 *
 * What it does — and does not — guarantee:
 *  - it only runs between `start(tourId)` and `stop()`; it never asks for the
 *    position before the courier starts a tour;
 *  - it keeps every fix that moved at least MIN_MOVE_M (15 m) from the previous
 *    kept one — so the trail drawn on the maps follows the streets — and sends
 *    them in one batch every SEND_INTERVAL_MS (10 s); a still courier sends a
 *    heartbeat every HEARTBEAT_MS (the API filters again);
 *  - fixes less precise than MAX_ACCURACY_M (Wi-Fi/cell positions at start-up)
 *    are not kept: they would make the vehicle jump hundreds of metres;
 *  - failed sends are buffered (bounded) and flushed when the network returns;
 *  - mobile browsers suspend JavaScript when the screen locks or the app goes
 *    to the background: positions then simply stop until the page is visible
 *    again. A PWA cannot guarantee continuous background GPS — this is
 *    documented and shown to the courier, never worked around.
 */

export type TrackerStatus = 'idle' | 'requesting' | 'active' | 'denied' | 'unavailable' | 'error';

export interface TrackerState {
  status: TrackerStatus;
  tourId: string | null;
  lastFixAt: number | null;
  lastSentAt: number | null;
  accuracyM: number | null;
  pending: number;
  /** Browser tab hidden: the OS may be throttling or pausing us. */
  backgrounded: boolean;
}

export interface Fix {
  latitude: number;
  longitude: number;
  accuracyM?: number;
  speedMps?: number;
  heading?: number;
  capturedAt: string;
}

export type SendFn = (tourId: string, points: Fix[]) => Promise<unknown>;

const SEND_INTERVAL_MS = 10_000;
const HEARTBEAT_MS = 2 * 60_000;
/** Same as the API's filter: denser fixes would be dropped server-side anyway. */
const MIN_MOVE_M = 15;
const MAX_ACCURACY_M = 100;
const MAX_BUFFER = 600;
/** The API accepts up to 120 points per call. */
const BATCH_MAX = 120;

function distance(a: Fix, b: Fix) {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export class LocationTracker {
  private state: TrackerState = {
    status: 'idle',
    tourId: null,
    lastFixAt: null,
    lastSentAt: null,
    accuracyM: null,
    pending: 0,
    backgrounded: false,
  };
  private listeners = new Set<(s: TrackerState) => void>();
  private watchId: number | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private latest: Fix | null = null;
  private lastQueued: Fix | null = null;
  private buffer: Fix[] = [];
  private sending = false;

  constructor(private readonly send: SendFn) {}

  getState = () => this.state;

  subscribe = (fn: (s: TrackerState) => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  private set(patch: Partial<TrackerState>) {
    this.state = { ...this.state, ...patch, pending: this.buffer.length };
    this.listeners.forEach(fn => fn(this.state));
  }

  /** Must be called from a user gesture (tap on "Start my tour"). */
  start(tourId: string) {
    if (this.state.tourId === tourId && this.watchId !== null) return;
    this.stopWatching();
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      this.set({ status: 'unavailable', tourId });
      return;
    }
    this.set({ status: 'requesting', tourId });
    this.watchId = navigator.geolocation.watchPosition(
      pos => {
        this.latest = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyM: pos.coords.accuracy ?? undefined,
          speedMps: pos.coords.speed ?? undefined,
          heading: pos.coords.heading ?? undefined,
          capturedAt: new Date(pos.timestamp).toISOString(),
        };
        const first = this.state.lastFixAt === null;
        this.set({
          status: 'active',
          lastFixAt: pos.timestamp,
          accuracyM: pos.coords.accuracy ?? null,
        });
        this.keep(this.latest, false);
        if (first) void this.tick();
      },
      err => {
        if (err.code === err.PERMISSION_DENIED) {
          this.stopWatching();
          this.set({ status: 'denied' });
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          this.set({ status: 'unavailable' });
        } else {
          // TIMEOUT: keep watching, the next fix may arrive.
          this.set({ status: this.state.lastFixAt ? 'active' : 'error' });
        }
      },
      { enableHighAccuracy: true, maximumAge: 15_000, timeout: 60_000 }
    );
    this.timer = setInterval(() => void this.tick(), SEND_INTERVAL_MS);
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('online', this.onOnline);
  }

  /** Stops collecting immediately; pending fixes are flushed once, best-effort. */
  async stop() {
    const tourId = this.state.tourId;
    this.stopWatching();
    if (tourId && this.buffer.length) await this.flush(tourId).catch(() => undefined);
    this.buffer = [];
    this.latest = null;
    this.lastQueued = null;
    this.set({ status: 'idle', tourId: null, lastFixAt: null, accuracyM: null });
  }

  private stopWatching() {
    if (this.watchId !== null) navigator.geolocation.clearWatch(this.watchId);
    this.watchId = null;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (typeof document !== 'undefined')
      document.removeEventListener('visibilitychange', this.onVisibility);
    if (typeof window !== 'undefined') window.removeEventListener('online', this.onOnline);
  }

  private onVisibility = () => {
    const hidden = document.visibilityState === 'hidden';
    this.set({ backgrounded: hidden });
    if (!hidden) void this.tick();
  };

  private onOnline = () => void this.tick();

  /**
   * Buffers a fix when it moved MIN_MOVE_M from the last kept one (or, for the
   * periodic heartbeat, when nothing was kept for HEARTBEAT_MS).
   */
  private keep(fix: Fix, heartbeat: boolean) {
    if (fix === this.lastQueued) return;
    if (fix.accuracyM != null && fix.accuracyM > MAX_ACCURACY_M) return;
    const moved = !this.lastQueued || distance(this.lastQueued, fix) >= MIN_MOVE_M;
    const silent =
      heartbeat &&
      (!this.lastQueued ||
        new Date(fix.capturedAt).getTime() - new Date(this.lastQueued.capturedAt).getTime() >=
          HEARTBEAT_MS);
    if (!moved && !silent) return;
    this.buffer = [...this.buffer, fix].slice(-MAX_BUFFER);
    this.lastQueued = fix;
    this.set({});
  }

  private async tick() {
    const tourId = this.state.tourId;
    if (!tourId) return;
    if (this.latest) this.keep(this.latest, true);
    await this.flush(tourId).catch(() => undefined);
  }

  private async flush(tourId: string) {
    if (this.sending || this.buffer.length === 0) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.set({});
      return;
    }
    this.sending = true;
    const batch = this.buffer.slice(0, BATCH_MAX);
    try {
      await this.send(tourId, batch);
      this.buffer = this.buffer.slice(batch.length);
      this.set({ lastSentAt: Date.now() });
    } catch (err) {
      // 409 = the server no longer accepts positions for this tour (paused,
      // completed, sharing stopped): drop the buffer instead of retrying forever.
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 409 || status === 404 || status === 403) {
        this.buffer = [];
        this.stopWatching();
        this.set({ status: 'idle', tourId: null });
      } else {
        this.set({});
      }
      throw err;
    } finally {
      this.sending = false;
    }
  }
}
