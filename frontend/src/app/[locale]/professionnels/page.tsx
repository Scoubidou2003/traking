'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  BarChart3,
  Check,
  ClipboardList,
  FileSpreadsheet,
  Map,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Users,
} from 'lucide-react';
import { PublicLayout } from '@/components/app/PublicLayout';
import { Reveal, SectionHeading } from '@/components/marketing/Motion';
import { ContactForm } from '@/components/marketing/ContactForm';
import { Button } from '@/components/ui/button';

const FEATURES = [
  { key: 'tours', icon: ClipboardList },
  { key: 'map', icon: Map },
  { key: 'app', icon: Smartphone },
  { key: 'scan', icon: ScanLine },
  { key: 'proof', icon: ShieldCheck },
  { key: 'team', icon: Users },
  { key: 'stats', icon: BarChart3 },
  { key: 'export', icon: FileSpreadsheet },
] as const;

export default function BusinessPage() {
  const t = useTranslations('app.business');
  return (
    <PublicLayout>
      <section className="relative overflow-hidden border-b bg-gradient-to-br from-primary to-[hsl(205_60%_22%)] text-primary-foreground">
        <div className="ht-blob absolute -right-20 top-0 h-96 w-96 rounded-full bg-brand/25 blur-3xl" />
        <div className="relative mx-auto max-w-7xl px-4 py-20">
          <p className="ht-fade-up text-sm font-semibold uppercase tracking-widest text-brand">
            {t('eyebrow')}
          </p>
          <h1
            className="ht-rise mt-3 max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl"
            style={{ animationDelay: '80ms' }}
          >
            {t('title')}
          </h1>
          <p
            className="ht-rise mt-4 max-w-2xl text-lg opacity-85"
            style={{ animationDelay: '160ms' }}
          >
            {t('subtitle')}
          </p>
          <div className="ht-fade-up mt-8 flex flex-wrap gap-3" style={{ animationDelay: '240ms' }}>
            <Button asChild size="lg" className="bg-brand text-brand-foreground hover:bg-brand/90">
              <a href="#contact">{t('cta')}</a>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="border-white/30 bg-transparent text-white hover:bg-white/10"
            >
              <Link href="/login">{t('login')}</Link>
            </Button>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16">
        <SectionHeading eyebrow={t('featuresEyebrow')} title={t('featuresTitle')} />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(({ key, icon: Icon }, i) => (
            <Reveal key={key} delay={(i % 4) * 80}>
              <div className="ht-lift h-full rounded-2xl border bg-card p-5">
                <Icon className="mb-3 h-6 w-6 text-brand" />
                <p className="font-semibold">{t(`features.${key}.title`)}</p>
                <p className="mt-1 text-sm text-muted-foreground">{t(`features.${key}.body`)}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="border-y bg-card">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-16 md:grid-cols-3">
          {(['starter', 'pro', 'enterprise'] as const).map((plan, i) => (
            <Reveal key={plan} delay={i * 100}>
              <div
                className={`ht-lift flex h-full flex-col rounded-2xl border p-6 ${plan === 'pro' ? 'border-brand bg-accent/40' : 'bg-background'}`}
              >
                <p className="text-sm font-semibold uppercase tracking-wider text-brand">
                  {t(`plans.${plan}.name`)}
                </p>
                <p className="mt-2 text-sm text-muted-foreground">{t(`plans.${plan}.for`)}</p>
                <ul className="mt-5 flex-1 space-y-2 text-sm">
                  {[1, 2, 3, 4].map(n => (
                    <li key={n} className="flex gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" />{' '}
                      {t(`plans.${plan}.f${n}`)}
                    </li>
                  ))}
                </ul>
                <p className="mt-6 text-sm font-medium">{t('onQuote')}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      <section
        id="contact"
        className="mx-auto grid max-w-7xl scroll-mt-24 gap-10 px-4 py-16 lg:grid-cols-[1fr_1.3fr]"
      >
        <SectionHeading
          eyebrow={t('contactEyebrow')}
          title={t('contactTitle')}
          subtitle={t('contactSubtitle')}
        />
        <Reveal>
          <ContactForm kind="BUSINESS" />
        </Reveal>
      </section>
    </PublicLayout>
  );
}
