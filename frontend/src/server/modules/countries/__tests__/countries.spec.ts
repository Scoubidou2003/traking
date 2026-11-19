import { validate } from 'class-validator';
import { COUNTRIES, IsCountryCode, findCountry, isCountryCode } from '@/server/modules/countries/countries';
import { CountriesService } from '@/server/modules/countries/countries.service';

class Dto {
  @IsCountryCode() country: string;
  @IsCountryCode({ each: true }) served: string[];
}

describe('countries reference list', () => {
  it('covers every country with unique codes and valid data', () => {
    expect(COUNTRIES.length).toBeGreaterThan(240);
    expect(new Set(COUNTRIES.map((c) => c.code)).size).toBe(COUNTRIES.length);
    for (const c of COUNTRIES) {
      expect(c.code).toMatch(/^[A-Z]{2}$/);
      expect(c.dial).toMatch(/^[1-9]\d{0,3}$/);
      expect(c.currency).toMatch(/^[A-Z]{3}$/);
      expect(() => new Intl.DateTimeFormat('en', { timeZone: c.timezone })).not.toThrow();
    }
  });

  it('keeps the formats the app relies on (FR, CM)', () => {
    expect(findCountry('FR')).toMatchObject({
      dial: '33',
      trunkPrefix: '0',
      usesPostalCode: true,
      currency: 'EUR',
      timezone: 'Europe/Paris',
    });
    expect(findCountry('CM')).toMatchObject({
      dial: '237',
      trunkPrefix: null,
      usesPostalCode: false,
      currency: 'XAF',
      timezone: 'Africa/Douala',
    });
  });

  it('validates codes against the list', async () => {
    expect(isCountryCode('CM')).toBe(true);
    expect(isCountryCode('ZZ')).toBe(false);
    expect(isCountryCode('fr')).toBe(false);

    const ok = Object.assign(new Dto(), { country: 'SN', served: ['FR', 'BE'] });
    expect(await validate(ok)).toHaveLength(0);
    const bad = Object.assign(new Dto(), { country: 'ZZ', served: ['FR', 'QQ'] });
    expect((await validate(bad)).map((e) => e.property).sort()).toEqual(['country', 'served']);
  });
});

describe('CountriesService', () => {
  const service = new CountriesService();

  it('names and sorts countries in the requested language, French by default', () => {
    const fr = service.list(undefined);
    expect(fr.find((c) => c.code === 'DE')?.name).toBe('Allemagne');
    const en = service.list('en-GB');
    expect(en.find((c) => c.code === 'DE')?.name).toBe('Germany');
    const names = en.map((c) => c.name);
    expect(names).toEqual([...names].sort(new Intl.Collator('en').compare));
  });
});
