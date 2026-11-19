import { COUNTRY_ROWS } from '@/server/modules/countries/countries.data';
import { COUNTRY_POSITIONS, DOMESTIC_ROUTE_KM, routeDistanceKm } from '@/server/modules/countries/countries.geo';

describe('country positions', () => {
  it('knows every country of the reference list, with valid coordinates', () => {
    const codes = COUNTRY_ROWS.map(([code]) => code);
    expect(Object.keys(COUNTRY_POSITIONS).sort()).toEqual([...codes].sort());
    for (const [lat, lng] of Object.values(COUNTRY_POSITIONS)) {
      expect(Math.abs(lat)).toBeLessThanOrEqual(90);
      expect(Math.abs(lng)).toBeLessThanOrEqual(180);
    }
  });

  it('measures routes between capitals', () => {
    // Paris – Madrid ≈ 1 050 km, Paris – Yaoundé ≈ 5 000 km.
    expect(routeDistanceKm('FR', 'ES')).toBeGreaterThan(1000);
    expect(routeDistanceKm('FR', 'ES')).toBeLessThan(1100);
    expect(routeDistanceKm('FR', 'CM')).toBeGreaterThan(4900);
    expect(routeDistanceKm('FR', 'CM')).toBeLessThan(5100);
    expect(routeDistanceKm('FR', 'ES')).toBe(routeDistanceKm('ES', 'FR'));
  });

  it('never goes below a domestic route, and ignores unknown codes', () => {
    expect(routeDistanceKm('FR', 'FR')).toBe(DOMESTIC_ROUTE_KM);
    expect(routeDistanceKm('IT', 'VA')).toBe(DOMESTIC_ROUTE_KM);
    expect(routeDistanceKm('FR', 'ZZ')).toBeNull();
  });
});
