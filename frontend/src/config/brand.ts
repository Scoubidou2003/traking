/**
 * Brand identity — the ONLY place the product name, tagline and contacts are
 * defined. Components read from here; renaming the product (pending the
 * trademark clearance documented in docs/BRAND.md) is a one-file change.
 *
 * The visual mark lives in components/brand/Logo.tsx and colours in
 * app/globals.css (`--primary`, `--brand-accent`).
 */
export const brand = {
  name: 'HexaTrace',
  /** Short form used in tight spaces (mobile header, favicon title). */
  shortName: 'HexaTrace',
  tagline: {
    fr: 'La livraison, en toute traçabilité.',
    en: 'Delivery, fully traceable.',
  },
  supportEmail: 'support@hexatraces.com',
  legalEntity: 'HexaTrace SAS',
  /**
   * Legal notice (publisher, host). An empty field is left out of the legal
   * pages; fill in the address, registration number (RCS / SIREN) and the
   * publication director's name as soon as they are known.
   */
  legal: {
    address: '',
    registration: '',
    /** Empty: the pages name the company's president, its legal representative. */
    publicationDirector: '',
    host: 'Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, États-Unis — vercel.com',
    dpoEmail: 'privacy@hexatraces.com',
  },
} as const;

/** True while the company details above are still placeholders. */
export const legalDetailsPending = brand.legalEntity.includes('à définir');

export type BrandLocale = keyof typeof brand.tagline;

export function brandTagline(locale: string): string {
  return brand.tagline[(locale === 'en' ? 'en' : 'fr') as BrandLocale];
}
