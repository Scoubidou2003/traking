'use client';

import { useLocale, useTranslations } from 'next-intl';
import { PublicLayout } from '@/components/app/PublicLayout';
import { brand, legalDetailsPending } from '@/config/brand';

/** Date of the current version of the legal texts. */
const UPDATED_AT = new Date('2026-11-22T00:00:00Z');

/**
 * A legal page (privacy policy, terms): title, date, a table of contents and
 * one anchored section per entry, filled with the company details of
 * config/brand.ts.
 */
export function LegalDocument({
  kind,
  sections,
}: {
  kind: 'privacy' | 'terms';
  sections: readonly string[];
}) {
  const t = useTranslations('app.legal');
  const locale = useLocale();
  const values = {
    entity: brand.legalEntity,
    // Company name followed by whichever of address / registration are known.
    publisher: [brand.legalEntity, brand.legal.address, brand.legal.registration]
      .filter(Boolean)
      .join(', '),
    director: brand.legal.publicationDirector || t('directorDefault', { entity: brand.legalEntity }),
    host: brand.legal.host,
    email: brand.supportEmail,
    dpo: brand.legal.dpoEmail,
  };
  const date = UPDATED_AT.toLocaleDateString(locale === 'en' ? 'en-GB' : 'fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  return (
    <PublicLayout>
      <div className="border-b bg-gradient-to-b from-card to-background">
        <div className="mx-auto max-w-5xl px-4 py-12">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            {t(kind === 'privacy' ? 'privacyTitle' : 'termsTitle')}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">{t('updated', { date })}</p>
          {legalDetailsPending && (
            <p className="mt-4 rounded-md border border-warning/40 bg-warning/5 p-3 text-sm">
              {t('draftNotice')}
            </p>
          )}
        </div>
      </div>
      <div className="mx-auto grid max-w-5xl gap-10 px-4 py-12 lg:grid-cols-[14rem_1fr]">
        <nav aria-label={t('onThisPage')} className="lg:sticky lg:top-24 lg:self-start">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t('onThisPage')}
          </p>
          <ol className="space-y-1.5 text-sm">
            {sections.map(s => (
              <li key={s}>
                <a
                  href={`#${s}`}
                  className="text-muted-foreground transition-colors hover:text-foreground"
                >
                  {t(`${kind}.${s}.title`)}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <article className="space-y-10">
          {sections.map(s => (
            <section key={s} id={s} className="scroll-mt-24 space-y-3">
              <h2 className="text-lg font-semibold">{t(`${kind}.${s}.title`)}</h2>
              {t(`${kind}.${s}.body`, values)
                .split('\n\n')
                .map(p => (
                  <p key={p} className="leading-relaxed text-muted-foreground">
                    {p}
                  </p>
                ))}
            </section>
          ))}
          <p className="border-t pt-6 text-sm">{t('contact', { email: brand.supportEmail })}</p>
        </article>
      </div>
    </PublicLayout>
  );
}
