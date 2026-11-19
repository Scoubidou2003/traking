import { Injectable } from '@nestjs/common';
import { COUNTRIES, CountryInfo } from './countries';

export type LocalizedCountry = CountryInfo & { name: string };

const SUPPORTED_LANGS = ['fr', 'en'] as const;

@Injectable()
export class CountriesService {
  /** The list never changes at runtime: localize and sort once per language. */
  private readonly cache = new Map<string, LocalizedCountry[]>();

  list(lang: string | undefined): LocalizedCountry[] {
    const locale = SUPPORTED_LANGS.find((l) => lang?.toLowerCase().startsWith(l)) ?? 'fr';
    let list = this.cache.get(locale);
    if (!list) {
      const names = new Intl.DisplayNames([locale], { type: 'region' });
      const collator = new Intl.Collator(locale);
      list = COUNTRIES.map((c) => ({ ...c, name: names.of(c.code) ?? c.code })).sort((a, b) =>
        collator.compare(a.name, b.name),
      );
      this.cache.set(locale, list);
    }
    return list;
  }
}
