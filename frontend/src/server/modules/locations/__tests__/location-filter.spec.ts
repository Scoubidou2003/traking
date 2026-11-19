import { distanceMeters, filterFixes, MAX_SILENCE_MS } from '@/server/modules/locations/location-filter';

const t0 = new Date('2026-11-02T10:00:00Z').getTime();
const at = (s: number) => new Date(t0 + s * 1000);
const window = { notBefore: at(-60), notAfter: at(3600) };

describe('location filter', () => {
  it('computes a plausible distance (Paris → Lyon ≈ 392 km)', () => {
    const d = distanceMeters(
      { latitude: 48.8566, longitude: 2.3522 },
      { latitude: 45.764, longitude: 4.8357 },
    );
    expect(d / 1000).toBeGreaterThan(385);
    expect(d / 1000).toBeLessThan(400);
  });

  it('drops near-identical fixes but keeps a heartbeat after the silence window', () => {
    const p = { latitude: 45.76, longitude: 4.84 };
    const { kept, ignored } = filterFixes(
      [
        { ...p, capturedAt: at(0) },
        { ...p, capturedAt: at(30) },
        { ...p, capturedAt: at(MAX_SILENCE_MS / 1000) },
      ],
      null,
      window,
    );
    expect(kept.map((k) => k.capturedAt)).toEqual([at(0), at(MAX_SILENCE_MS / 1000)]);
    expect(ignored).toBe(1);
  });

  it('keeps fixes that moved, sorted by capture time', () => {
    const { kept } = filterFixes(
      [
        { latitude: 45.761, longitude: 4.84, capturedAt: at(60) },
        { latitude: 45.76, longitude: 4.84, capturedAt: at(0) },
      ],
      null,
      window,
    );
    expect(kept.map((k) => k.capturedAt)).toEqual([at(0), at(60)]);
  });

  it('rejects out-of-window, inaccurate and older-than-previous fixes', () => {
    const previous = { latitude: 45.7, longitude: 4.8, capturedAt: at(100) };
    const { kept, ignored } = filterFixes(
      [
        { latitude: 45.8, longitude: 4.8, capturedAt: at(-3600) },
        { latitude: 45.8, longitude: 4.8, capturedAt: at(99_999) },
        { latitude: 45.8, longitude: 4.8, accuracyM: 2000, capturedAt: at(200) },
        { latitude: 45.8, longitude: 4.8, capturedAt: at(50) },
      ],
      previous,
      window,
    );
    expect(kept).toHaveLength(0);
    expect(ignored).toBe(4);
  });
});
