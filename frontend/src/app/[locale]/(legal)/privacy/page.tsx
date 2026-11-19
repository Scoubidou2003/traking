'use client';

import { useTranslations } from 'next-intl';
import { PublicLayout } from '@/components/app/PublicLayout';
import { brand } from '@/config/brand';

/**
 * Information notice skeleton. The text states what the software does; the
 * legal basis, controller identity and retention commitments must be completed
 * and validated by counsel before launch (see docs/HEXATRACE.md, "Conformité").
 */
export default function PrivacyPage() {
  const t = useTranslations('app.legal');
  const sections = ['data', 'tracking', 'gps', 'proofs', 'retention', 'rights'] as const;
  return (
    <PublicLayout>
      <article className="mx-auto max-w-3xl space-y-6 px-4 py-12">
        <h1 className="text-2xl font-semibold tracking-tight">{t('privacyTitle')}</h1>
        <p className="rounded-md border border-warning/40 bg-warning/5 p-3 text-sm">
          {t('draftNotice')}
        </p>
        {sections.map(s => (
          <section key={s} className="space-y-1">
            <h2 className="font-medium">{t(`privacy.${s}.title`)}</h2>
            <p className="text-sm text-muted-foreground">{t(`privacy.${s}.body`)}</p>
          </section>
        ))}
        <p className="text-sm">{t('contact', { email: brand.supportEmail })}</p>
      </article>
    </PublicLayout>
  );
}
