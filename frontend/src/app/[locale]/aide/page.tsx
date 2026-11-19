'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  CalendarClock,
  MessageCircleQuestion,
  PackageSearch,
  Search,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { PublicLayout } from '@/components/app/PublicLayout';
import { Reveal, SectionHeading } from '@/components/marketing/Motion';
import { ContactForm } from '@/components/marketing/ContactForm';
import { Input } from '@/components/ui/input';

const TOPICS = [
  { key: 'tracking', icon: PackageSearch, questions: ['t1', 't2', 't3'] },
  { key: 'sending', icon: Wallet, questions: ['s1', 's2', 's3', 's4'] },
  { key: 'receiving', icon: CalendarClock, questions: ['r1', 'r2', 'r3'] },
  { key: 'account', icon: MessageCircleQuestion, questions: ['a1', 'a2', 'a3'] },
] as const;

export default function HelpPage() {
  const t = useTranslations('app.help');
  const [search, setSearch] = useState('');
  const s = search.trim().toLowerCase();

  return (
    <PublicLayout>
      <section className="border-b bg-gradient-to-b from-card to-background">
        <div className="mx-auto max-w-4xl px-4 py-14 text-center">
          <h1 className="ht-fade-up text-3xl font-semibold tracking-tight sm:text-5xl">
            {t('title')}
          </h1>
          <p className="ht-fade-up mt-3 text-muted-foreground" style={{ animationDelay: '80ms' }}>
            {t('subtitle')}
          </p>
          <div
            className="ht-fade-up relative mx-auto mt-8 max-w-xl"
            style={{ animationDelay: '160ms' }}
          >
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={t('searchPlaceholder')}
              aria-label={t('searchPlaceholder')}
              className="h-14 rounded-full pl-12 text-base shadow-sm"
            />
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-5xl space-y-12 px-4 py-14">
        {TOPICS.map(({ key, icon: Icon, questions }) => {
          const visible = questions.filter(
            q => !s || `${t(`faq.${q}.q`)} ${t(`faq.${q}.a`)}`.toLowerCase().includes(s)
          );
          if (visible.length === 0) return null;
          return (
            <section key={key}>
              <Reveal className="mb-4 flex items-center gap-3">
                <span className="rounded-xl bg-accent p-2 text-accent-foreground">
                  <Icon className="h-5 w-5" />
                </span>
                <h2 className="text-xl font-semibold">{t(`topics.${key}`)}</h2>
              </Reveal>
              <div className="space-y-3">
                {visible.map((q, i) => (
                  <Reveal key={q} delay={i * 50}>
                    <details className="group rounded-xl border bg-card p-4 open:shadow-sm">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                        {t(`faq.${q}.q`)}
                        <span className="text-xl text-brand transition-transform group-open:rotate-45">
                          +
                        </span>
                      </summary>
                      <p className="mt-3 text-sm text-muted-foreground">{t(`faq.${q}.a`)}</p>
                    </details>
                  </Reveal>
                ))}
              </div>
            </section>
          );
        })}

        <div className="grid gap-4 sm:grid-cols-3">
          {[
            ['/track', 'linkTrack'],
            ['/recevoir', 'linkReceive'],
            ['/envoyer', 'linkSend'],
          ].map(([href, key]) => (
            <Link
              key={key}
              href={href}
              className="ht-lift rounded-2xl border bg-card p-4 text-sm font-medium"
            >
              {t(key)} →
            </Link>
          ))}
        </div>

        <section id="contact" className="scroll-mt-24">
          <SectionHeading title={t('contactTitle')} subtitle={t('contactSubtitle')} />
          <ContactForm kind="SUPPORT" />
        </section>

        <section id="reclamation" className="scroll-mt-24">
          <SectionHeading title={t('claimTitle')} subtitle={t('claimSubtitle')} />
          <Reveal className="mb-4 flex items-start gap-3 rounded-xl border border-warning/40 bg-warning/5 p-4 text-sm">
            <ShieldAlert className="h-5 w-5 shrink-0 text-warning" /> {t('claimNote')}
          </Reveal>
          <ContactForm kind="CLAIM" />
        </section>
      </div>
    </PublicLayout>
  );
}
