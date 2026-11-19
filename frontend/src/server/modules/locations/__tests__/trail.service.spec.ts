import { ConfigService } from '@/server/config';
import { TrailService, type LatLng } from '@/server/modules/locations/trail.service';
import type { RoutingService } from '@/server/modules/locations/routing.service';
import type { LoggerService } from '@/server/logging/logger';

const A: LatLng = [3.86, 11.48];
const B: LatLng = [3.861, 11.482]; // ~250 m from A
const NEAR_A: LatLng = [3.8601, 11.4801]; // ~15 m from A

function make(route: jest.Mock) {
  const service = new TrailService(
    { route } as unknown as RoutingService,
    { get: () => undefined } as unknown as ConfigService,
    { debug: jest.fn() } as unknown as LoggerService,
  );
  // The service is off under NODE_ENV=test (no network in the suites): force it on.
  Object.defineProperty(service, 'enabled', { get: () => true });
  return service;
}
const flush = () => new Promise((r) => setImmediate(r));

describe('TrailService', () => {
  it('keeps close fixes as they are and never waits for the router', async () => {
    const route = jest.fn();
    const s = make(route);
    expect(s.onRoads([A, NEAR_A])).toEqual([A, NEAR_A]);
    expect(route).not.toHaveBeenCalled();
  });

  it('draws a long gap straight first, then along the road once known', async () => {
    const road: LatLng[] = [
      [3.86, 11.4805],
      [3.8605, 11.4815],
      [3.861, 11.4818],
    ];
    const route = jest.fn().mockResolvedValue({ distanceM: 300, durationS: 40, path: road });
    const s = make(route);
    expect(s.onRoads([A, B])).toEqual([A, B]);
    await flush();
    expect(s.onRoads([A, B])).toEqual([A, ...road, B]);
    expect(route).toHaveBeenCalledTimes(1);
  });

  it('keeps the straight segment when the road would be a long detour', async () => {
    const route = jest
      .fn()
      .mockResolvedValue({ distanceM: 2_000, durationS: 300, path: [A, [3.87, 11.49], B] });
    const s = make(route);
    s.onRoads([A, B]);
    await flush();
    expect(s.onRoads([A, B])).toEqual([A, B]);
  });

  it('falls back to straight segments when the router is unavailable', async () => {
    const route = jest.fn().mockRejectedValue(new Error('down'));
    const s = make(route);
    s.onRoads([A, B]);
    await flush();
    expect(s.onRoads([A, B])).toEqual([A, B]);
    expect(route).toHaveBeenCalledTimes(1); // not retried on every poll
  });
});
