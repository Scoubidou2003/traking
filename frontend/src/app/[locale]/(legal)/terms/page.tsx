'use client';

import { useTranslations } from 'next-intl';
import { PublicLayout } from '@/components/app/PublicLayout';
import { brand } from '@/config/brand';

export default function TermsPage() {
  const t = useTranslations('app.legal');
  const sections = ['service', 'accounts', 'data', 'availability', 'liability'] as const;
  return (
    <PublicLayout>
      <article className="mx-auto max-w-3xl space-y-6 px-4 py-12">
        <h1 className="text-2xl font-semibold tracking-tight">{t('termsTitle')}</h1>
        <p className="rounded-md border border-warning/40 bg-warning/5 p-3 text-sm">
          {t('draftNotice')}
        </p>
        {sections.map(s => (
          <section key={s} className="space-y-1">
            <h2 className="font-medium">{t(`terms.${s}.title`)}</h2>
            <p className="text-sm text-muted-foreground">{t(`terms.${s}.body`)}</p>
          </section>
        ))}
        <p className="text-sm">{t('contact', { email: brand.supportEmail })}</p>
      </article>
    </PublicLayout>
  );
}
