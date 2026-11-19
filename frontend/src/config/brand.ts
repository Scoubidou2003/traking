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
  supportEmail: 'support@hexatrace.example',
  legalEntity: 'HexaTrace (raison sociale à définir)',
} as const;

export type BrandLocale = keyof typeof brand.tagline;

export function brandTagline(locale: string): string {
  return brand.tagline[(locale === 'en' ? 'en' : 'fr') as BrandLocale];
}
