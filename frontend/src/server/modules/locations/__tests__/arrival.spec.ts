import { arrivalAt, motionOf, type ArrivalFix } from '@/server/modules/locations/arrival';

// Yaoundé, the address of the parcel in the field test.
const HOME = { latitude: 3.8619129, longitude: 11.4890706 };
/** A point `m` metres north of HOME (1° of latitude ≈ 111 320 m). */
const north = (m: number) => ({ latitude: HOME.latitude + m / 111_320, longitude: HOME.longitude });
const T0 = Date.parse('2026-11-18T11:30:00Z');
const fix = (m: number, s: number, speedMps?: number | null): ArrivalFix => ({
  ...north(m),
  capturedAt: new Date(T0 + s * 1000),
  speedMps,
});

describe('arrivalAt — one rule for the board and the recipient', () => {
  it('is at the door when close and walking', () => {
    const r = arrivalAt([fix(40, 0, 1.4), fix(7, 25, 1.4)], HOME, true, T0 + 26_000);
    expect(r).toMatchObject({ arrival: 'AT_DOOR' });
    expect(r!.distanceM).toBeLessThan(10);
  });

  it('is NOT at the door when driving past the house', () => {
    // 40 km/h, 47 m from the address, fix just received.
    const r = arrivalAt([fix(69, 0, 11.1), fix(47, 2, 11.1)], HOME, true, T0 + 2_500);
    expect(r).toMatchObject({ arrival: 'NEAR' });
  });

  it('measures the speed itself when the phone does not give it', () => {
    // Two fixes 15 m apart in 1.4 s ≈ 38 km/h: passing by.
    const passing = arrivalAt([fix(45, 0, null), fix(30, 1.4, null)], HOME, false, T0 + 2_000);
    expect(passing).toMatchObject({ arrival: 'ON_THE_WAY' });
    // Same two fixes 12 s apart: walking pace.
    const walking = arrivalAt([fix(45, 0, null), fix(30, 12, null)], HOME, false, T0 + 13_000);
    expect(walking).toMatchObject({ arrival: 'AT_DOOR' });
  });

  it('treats a courier who stopped sending fixes at the address as arrived', () => {
    // Last fix taken while still braking, then nothing for 30 s: the vehicle stayed.
    const r = arrivalAt([fix(60, 0, 8), fix(20, 3, 8)], HOME, true, T0 + 33_000);
    expect(r).toMatchObject({ arrival: 'AT_DOOR' });
  });

  it('announces "near" only for the next stop', () => {
    expect(arrivalAt([fix(300, 0, 10)], HOME, true, T0)).toMatchObject({ arrival: 'NEAR' });
    expect(arrivalAt([fix(300, 0, 10)], HOME, false, T0)).toMatchObject({
      arrival: 'ON_THE_WAY',
    });
  });

  it('returns null without any fix', () => {
    expect(arrivalAt([], HOME, true)).toBeNull();
  });
});

describe('motionOf', () => {
  it('is moving while fixes keep coming', () => {
    const r = motionOf([fix(60, 0), fix(45, 10), fix(30, 20)], T0 + 25_000);
    expect(r).toMatchObject({ motion: 'MOVING', stoppedForSeconds: null });
  });

  it('is stopped after a minute in the same place, counted from the arrival', () => {
    const r = motionOf([fix(60, 0), fix(40, 10), fix(7, 25)], T0 + 25_000 + 90_000);
    expect(r).toMatchObject({ motion: 'STOPPED', stoppedForSeconds: 90 });
  });

  it('says the position is outdated after 5 minutes without news', () => {
    expect(motionOf([fix(7, 0)], T0 + 6 * 60_000)).toMatchObject({ motion: 'STALE' });
  });
});
