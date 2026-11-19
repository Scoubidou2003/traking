import { estimateDays, estimatePrice } from '@/server/modules/public-services/platform-estimate';

describe('platform estimate', () => {
  it('prices by weight and distance', () => {
    // 6.9 + 2 × (1.2 + 0.6 × 1) = 10.5
    expect(estimatePrice(2, 1000, 'STANDARD')).toBe(10.5);
    // Rounded up to the half kilogram: 1.2 kg is billed 1.5 kg.
    expect(estimatePrice(1.2, 1000, 'STANDARD')).toBe(estimatePrice(1.5, 1000, 'STANDARD'));
    expect(estimatePrice(2, 5000, 'STANDARD')).toBeGreaterThan(estimatePrice(2, 1000, 'STANDARD'));
  });

  it('applies the express surcharge and the relay discount', () => {
    expect(estimatePrice(2, 1000, 'EXPRESS')).toBe(18.9);
    // 10.5 × 0.85 = 8.925: either cent is fine.
    expect(estimatePrice(2, 1000, 'RELAY')).toBeCloseTo(8.925, 1);
  });

  it('takes longer over longer routes, express being faster', () => {
    expect(estimateDays(1000, 'STANDARD')).toBe(4);
    expect(estimateDays(5000, 'STANDARD')).toBe(9);
    expect(estimateDays(5000, 'EXPRESS')).toBe(5);
    expect(estimateDays(300, 'EXPRESS')).toBe(2);
  });
});
