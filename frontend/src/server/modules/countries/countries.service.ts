import { COUNTRIES, type CountryInfo } from './countries';

export type LocalizedCountry = CountryInfo & { name: string };

const SUPPORTED_LANGS = ['fr', 'en'] as const;

/** Country reference list with localized names (backend: CountriesService). */
export class CountriesService {
  private readonly cache = new Map<string, LocalizedCountry[]>();

  list(lang: string | undefined): LocalizedCountry[] {
    const locale = SUPPORTED_LANGS.find(l => lang?.toLowerCase().startsWith(l)) ?? 'fr';
    let list = this.cache.get(locale);
    if (!list) {
      const names = new Intl.DisplayNames([locale], { type: 'region' });
      const collator = new Intl.Collator(locale);
      list = COUNTRIES.map(c => ({ ...c, name: names.of(c.code) ?? c.code })).sort((a, b) =>
        collator.compare(a.name, b.name)
      );
      this.cache.set(locale, list);
    }
    return list;
  }
}

export const countriesService = new CountriesService();
