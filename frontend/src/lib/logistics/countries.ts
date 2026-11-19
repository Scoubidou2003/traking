/**
 * Country helpers. The reference list itself is served by the API
 * (`GET /countries`, see `useCountries`) so the front end and the validation
 * on the server always agree. Nothing assumes French formats — postal codes are
 * optional and phone numbers are stored in international (E.164) form.
 */
export interface CountryInfo {
  code: string;
  name: string;
  dial: string;
  /** Leading digit dropped when converting a national number (0 in FR, none in CM). */
  trunkPrefix: string | null;
  usesPostalCode: boolean;
  currency: string;
  timezone: string;
}

/**
 * National or international input → E.164 ("06 12 34 56 78", FR → "+33612345678").
 * Returns null when the result is not plausible, so the form can say so. A
 * national number needs the country; an international one ("+…", "00…") does not.
 */
export function toE164(input: string, c: CountryInfo | undefined): string | null {
  const raw = input.replace(/[\s.\-()]/g, '');
  if (!raw) return null;
  let e164: string;
  if (raw.startsWith('+')) e164 = raw;
  else if (raw.startsWith('00')) e164 = `+${raw.slice(2)}`;
  else {
    if (!c) return null;
    const national =
      c.trunkPrefix && raw.startsWith(c.trunkPrefix) ? raw.slice(c.trunkPrefix.length) : raw;
    e164 = `+${c.dial}${national}`;
  }
  return /^\+[1-9]\d{5,14}$/.test(e164) ? e164 : null;
}

export function countryName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function countryFlag(code: string) {
  return String.fromCodePoint(...[...code].map(ch => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

/**
 * The visitor's country as far as the browser tells: its time zone when it is
 * a country's reference zone (Africa/Douala → CM), else the region of a
 * preferred language (fr-BE → BE). Undefined when nothing matches: the app is
 * used worldwide and never falls back to a fixed country.
 */
export function guessCountry(
  countries: readonly CountryInfo[],
  timeZone: string | undefined,
  languages: readonly string[]
): string | undefined {
  if (countries.length === 0) return undefined;
  const known = new Set(countries.map(c => c.code));
  const byZone = timeZone ? countries.find(c => c.timezone === timeZone) : undefined;
  if (byZone) return byZone.code;
  for (const tag of languages) {
    try {
      const region = new Intl.Locale(tag).region;
      if (region && known.has(region)) return region;
    } catch {
      // Malformed language tag: try the next one.
    }
  }
  return undefined;
}
