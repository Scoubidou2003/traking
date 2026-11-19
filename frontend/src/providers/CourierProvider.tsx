'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { LocationTracker, type TrackerState } from '@/lib/courier/locationTracker';
import { scanQueue, type QueuedScan } from '@/lib/courier/offlineQueue';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { useAuthStore } from '@/stores/auth.store';
import { useMyTours } from '@/hooks/logistics/queries';
import type { CourierTour } from '@/types/logistics';

interface CourierContextValue {
  tracker: LocationTracker;
  tracking: TrackerState;
  online: boolean;
  activeTour: CourierTour | null;
  queued: QueuedScan[];
  flushQueue: () => Promise<void>;
}

const Ctx = createContext<CourierContextValue | null>(null);

export function useOnline() {
  return useSyncExternalStore(
    cb => {
      window.addEventListener('online', cb);
      window.addEventListener('offline', cb);
      return () => {
        window.removeEventListener('online', cb);
        window.removeEventListener('offline', cb);
      };
    },
    () => navigator.onLine,
    () => true
  );
}

/**
 * Courier-app state shared by every courier screen: the GPS tracker (one per
 * session, so navigating between screens never restarts it), connectivity, the
 * tour in progress and the offline scan queue.
 */
export function CourierProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuthStore();
  const qc = useQueryClient();
  const online = useOnline();
  const tours = useMyTours();
  const [tracker] = useState(
    () => new LocationTracker((tourId, points) => logisticsApi.reportLocation(tourId, points))
  );
  const tracking = useSyncExternalStore(tracker.subscribe, tracker.getState, tracker.getState);
  const [queued, setQueued] = useState<QueuedScan[]>([]);

  const activeTour = useMemo(
    () => tours.data?.find(t => t.status === 'IN_PROGRESS' || t.status === 'PAUSED') ?? null,
    [tours.data]
  );

  // After a reload the tracker is idle: resume it only if the server says the
  // tour is in progress with sharing on (the permission was granted earlier).
  useEffect(() => {
    if (
      activeTour?.status === 'IN_PROGRESS' &&
      activeTour.trackingActive &&
      tracking.status === 'idle'
    ) {
      tracker.start(activeTour.id);
    }
    if ((!activeTour || activeTour.status !== 'IN_PROGRESS') && tracking.tourId) {
      void tracker.stop();
    }
  }, [activeTour, tracker, tracking.status, tracking.tourId]);

  useEffect(() => () => void tracker.stop(), [tracker]);

  useEffect(() => {
    if (!user) return;
    const sync = () => setQueued(scanQueue.list(user.id));
    sync();
    window.addEventListener('hexatrace:queue', sync);
    return () => window.removeEventListener('hexatrace:queue', sync);
  }, [user]);

  const flushQueue = useCallback(async () => {
    if (!user || !navigator.onLine) return;
    for (const item of scanQueue.list(user.id)) {
      try {
        await logisticsApi.scan({
          code: item.code,
          context: item.context,
          idempotencyKey: item.idempotencyKey,
          occurredAt: item.occurredAt,
        });
        scanQueue.remove(user.id, item.id);
      } catch (err) {
        const status = (err as { response?: { status?: number } })?.response?.status;
        // A definitive refusal (unknown parcel, wrong status…) will never succeed: drop it.
        if (status && status >= 400 && status < 500) scanQueue.remove(user.id, item.id);
        else {
          scanQueue.bump(user.id, item.id);
          break;
        }
      }
    }
    await qc.invalidateQueries({ queryKey: ['courier'] });
  }, [user, qc]);

  useEffect(() => {
    if (online && queued.length) void flushQueue();
  }, [online, queued.length, flushQueue]);

  const value = useMemo(
    () => ({ tracker, tracking, online, activeTour, queued, flushQueue }),
    [tracker, tracking, online, activeTour, queued, flushQueue]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCourierApp() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useCourierApp must be used inside CourierProvider');
  return ctx;
}
