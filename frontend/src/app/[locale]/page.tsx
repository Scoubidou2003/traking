'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import {
  ArrowRight,
  Bike,
  Building2,
  CalendarClock,
  Calculator,
  Globe2,
  Home,
  MapPin,
  PackageCheck,
  PackageSearch,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Timer,
  Zap,
} from 'lucide-react';
import { PublicLayout } from '@/components/app/PublicLayout';
import { TrackingSearch } from '@/components/app/TrackingSearch';
import { HeroScene } from '@/components/marketing/HeroScene';
import { CountUp, Reveal, SectionHeading } from '@/components/marketing/Motion';
import { FaqItem } from '@/components/marketing/FaqItem';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CountrySelect } from '@/components/app/CountrySelect';
import { useVisitorCountry } from '@/hooks/logistics/queries';
import { getFiguresBase } from '@/lib/env';
import { logisticsApi } from '@/services/logistics/logisticsApi';
import { brandTagline } from '@/config/brand';
import { cn } from '@/lib/utils';

/** Countries and territories of the reference list. */
const MAX_COUNTRIES = 243;

type Tab = 'track' | 'quote' | 'point';

export default function HomePage() {
  const t = useTranslations('app.home');
  const locale = useLocale();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('track');
  const [quote, setQuote] = useState({ from: '', to: '', weight: '1' });
  // Countries start from France (useVisitorCountry) until the user picks one.
  const visitor = useVisitorCountry();
  const from = quote.from || visitor;
  const to = quote.to || visitor;
  const [city, setCity] = useState('');
  /** Only one FAQ answer is open at a time. */
  const [openFaq, setOpenFaq] = useState<string | null>(null);
  const carriers = useQuery({
    queryKey: ['public', 'carriers'],
    queryFn: logisticsApi.carriers,
    meta: { silent: true },
  });
  const points = useQuery({
    queryKey: ['public', 'points', ''],
    queryFn: () => logisticsApi.points({}),
    meta: { silent: true },
  });
  const countries = new Set(carriers.data?.flatMap(c => c.servedCountries) ?? []);
  const base = getFiguresBase();

  const tabs: { key: Tab; icon: React.ComponentType<{ className?: string }> }[] = [
    { key: 'track', icon: PackageSearch },
    { key: 'quote', icon: Calculator },
    { key: 'point', icon: MapPin },
  ];

  return (
    <PublicLayout>
      {/* ---------------- Hero ---------------- */}
      <section className="relative overflow-hidden border-b bg-gradient-to-b from-card to-background">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 lg:grid-cols-[1.1fr_1fr] lg:py-20">
          <div className="space-y-6">
            <p className="ht-fade-up inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium">
              <span className="relative flex h-2 w-2 text-brand">
                <span className="ht-pulse relative h-2 w-2 rounded-full bg-brand" />
              </span>
              {brandTagline(locale)}
            </p>
            <h1
              className="ht-rise text-4xl font-semibold leading-tight tracking-tight sm:text-6xl"
              style={{ animationDelay: '80ms' }}
            >
              {t('heroTitle1')} <span className="ht-gradient-text">{t('heroTitle2')}</span>
            </h1>
            <p
              className="ht-rise max-w-xl text-lg text-muted-foreground"
              style={{ animationDelay: '160ms' }}
            >
              {t('heroSubtitle')}
            </p>

            <div
              className="ht-fade-up max-w-xl rounded-2xl border bg-card p-2 shadow-lg"
              style={{ animationDelay: '240ms' }}
            >
              <div className="mb-2 grid grid-cols-3 gap-1 rounded-xl bg-muted p-1" role="tablist">
                {tabs.map(({ key, icon: Icon }) => (
                  <button
                    key={key}
                    role="tab"
                    aria-selected={tab === key}
                    onClick={() => setTab(key)}
                    className={cn(
                      'flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-sm font-medium transition-all',
                      tab === key
                        ? 'bg-card text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <Icon className="h-4 w-4" /> <span className="truncate">{t(`tab.${key}`)}</span>
                  </button>
                ))}
              </div>
              <div className="p-2">
                {tab === 'track' && <TrackingSearch />}
                {tab === 'quote' && (
                  <form
                    className="grid gap-2 sm:grid-cols-[1fr_1fr_6rem_auto]"
                    onSubmit={e => {
                      e.preventDefault();
                      router.push(`/envoyer?from=${from}&to=${to}&w=${quote.weight}`);
                    }}
                  >
                    <CountrySelect
                      aria-label={t('from')}
                      value={from}
                      onChange={v => setQuote({ ...quote, from: v })}
                      className="h-12"
                    />
                    <CountrySelect
                      aria-label={t('to')}
                      value={to}
                      onChange={v => setQuote({ ...quote, to: v })}
                      className="h-12"
                    />
                    <Input
                      aria-label={t('weight')}
                      inputMode="decimal"
                      value={quote.weight}
                      onChange={e => setQuote({ ...quote, weight: e.target.value })}
                      className="h-12"
                      placeholder="kg"
                    />
                    <Button type="submit" className="h-12">
                      {t('seePrices')} <ArrowRight />
                    </Button>
                  </form>
                )}
                {tab === 'point' && (
                  <form
                    className="flex flex-col gap-2 sm:flex-row"
                    onSubmit={e => {
                      e.preventDefault();
                      router.push(`/points-relais?q=${encodeURIComponent(city.trim())}`);
                    }}
                  >
                    <Input
                      aria-label={t('cityOrPostal')}
                      placeholder={t('cityOrPostal')}
                      value={city}
                      onChange={e => setCity(e.target.value)}
                      className="h-12 flex-1"
                    />
                    <Button type="submit" className="h-12">
                      {t('findPoint')} <ArrowRight />
                    </Button>
                  </form>
                )}
              </div>
            </div>
          </div>
          <div className="ht-fade-up" style={{ animationDelay: '200ms' }}>
            <HeroScene />
          </div>
        </div>
      </section>

      {/* ---------------- Quick actions ---------------- */}
      <section className="mx-auto max-w-7xl px-4 py-14">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { href: '/track', key: 'qaTrack', icon: PackageSearch },
            { href: '/envoyer', key: 'qaSend', icon: PackageCheck },
            { href: '/recevoir', key: 'qaReceive', icon: CalendarClock },
            { href: '/points-relais', key: 'qaPoint', icon: MapPin },
          ].map(({ href, key, icon: Icon }, i) => (
            <Reveal key={key} delay={i * 80}>
              <Link
                href={href}
                className="ht-lift group flex h-full flex-col rounded-2xl border bg-card p-5"
              >
                <span className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-accent text-accent-foreground transition-transform group-hover:scale-110">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="font-semibold">{t(`${key}.title`)}</span>
                <span className="mt-1 flex-1 text-sm text-muted-foreground">
                  {t(`${key}.body`)}
                </span>
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand">
                  {t('go')}{' '}
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </span>
              </Link>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ---------------- Services ---------------- */}
      <section className="border-y bg-card">
        <div className="mx-auto max-w-7xl px-4 py-16">
          <SectionHeading
            eyebrow={t('servicesEyebrow')}
            title={t('servicesTitle')}
            subtitle={t('servicesSubtitle')}
          />
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {[
              { key: 'express', icon: Zap, tone: 'from-warning/20' },
              { key: 'standard', icon: Timer, tone: 'from-info/20' },
              { key: 'relay', icon: MapPin, tone: 'from-brand/20' },
              { key: 'pickup', icon: Home, tone: 'from-success/20' },
              { key: 'international', icon: Globe2, tone: 'from-chart-2/20' },
              { key: 'lastMile', icon: Bike, tone: 'from-destructive/15' },
            ].map(({ key, icon: Icon, tone }, i) => (
              <Reveal key={key} delay={(i % 3) * 90}>
                <div
                  className={cn(
                    'ht-lift relative h-full overflow-hidden rounded-2xl border bg-gradient-to-br to-transparent p-6',
                    tone
                  )}
                >
                  <Icon className="mb-4 h-7 w-7 text-brand" />
                  <h3 className="text-lg font-semibold">{t(`services.${key}.title`)}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">{t(`services.${key}.body`)}</p>
                  <p className="mt-4 text-xs font-medium uppercase tracking-wider text-brand">
                    {t(`services.${key}.tag`)}
                  </p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- How it works ---------------- */}
      <section className="mx-auto max-w-7xl px-4 py-16">
        <SectionHeading eyebrow={t('howEyebrow')} title={t('howTitle')} center />
        <div className="relative">
          {/* Decorative line behind the numbers (a list may only hold list items). */}
          <div
            aria-hidden="true"
            className="absolute left-0 right-0 top-6 hidden h-0.5 bg-gradient-to-r from-transparent via-border to-transparent md:block"
          />
          <ol className="relative grid gap-8 md:grid-cols-4">
            {['simulate', 'book', 'handover', 'follow'].map((key, i) => (
              <Reveal as="li" key={key} delay={i * 120} className="relative text-center">
                <span className="relative mx-auto flex h-12 w-12 items-center justify-center rounded-full border-4 border-background bg-primary text-lg font-semibold text-primary-foreground shadow">
                  {i + 1}
                </span>
                <h3 className="mt-4 font-semibold">{t(`how.${key}.title`)}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{t(`how.${key}.body`)}</p>
              </Reveal>
            ))}
          </ol>
        </div>
        <Reveal className="mt-10 text-center">
          <Button asChild size="lg">
            <Link href="/envoyer">
              {t('startShipment')} <ArrowRight />
            </Link>
          </Button>
        </Reveal>
      </section>

      {/* ---------- Figures: starting values + live counts from the API ---------- */}
      <section className="bg-primary text-primary-foreground">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-14 sm:grid-cols-3">
          {[
            { label: 'figCarriers', value: base.carriers + (carriers.data?.length ?? 0) },
            { label: 'figPoints', value: base.points + (points.data?.length ?? 0) },
            {
              label: 'figCountries',
              // Never more than the countries that exist.
              value: Math.min(MAX_COUNTRIES, base.countries + countries.size),
            },
          ].map(f => (
            <Reveal key={f.label} className="text-center">
              <p className="text-5xl font-semibold">
                <CountUp value={f.value} />
              </p>
              <p className="mt-2 text-sm opacity-80">{t(f.label)}</p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ---------------- Trust / features ---------------- */}
      <section className="mx-auto max-w-7xl px-4 py-16">
        <SectionHeading eyebrow={t('whyEyebrow')} title={t('whyTitle')} />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { key: 'trace', icon: ScanLine },
            { key: 'proof', icon: ShieldCheck },
            { key: 'mobile', icon: Smartphone },
            { key: 'privacy', icon: ShieldCheck },
          ].map(({ key, icon: Icon }, i) => (
            <Reveal key={key} delay={i * 80}>
              <div className="h-full rounded-2xl border bg-card p-5">
                <Icon className="mb-3 h-6 w-6 text-brand" />
                <p className="font-semibold">{t(`why.${key}.title`)}</p>
                <p className="mt-1 text-sm text-muted-foreground">{t(`why.${key}.body`)}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ---------------- Business band ---------------- */}
      <section className="mx-auto max-w-7xl px-4 pb-16">
        <Reveal>
          <div className="relative overflow-hidden rounded-3xl border bg-gradient-to-br from-primary to-[hsl(205_60%_22%)] p-8 text-primary-foreground sm:p-12">
            <div className="ht-blob absolute -right-10 -top-10 h-64 w-64 rounded-full bg-brand/30 blur-3xl" />
            <div className="relative grid items-center gap-6 md:grid-cols-[1.5fr_1fr]">
              <div>
                <Building2 className="mb-4 h-8 w-8 text-brand" />
                <h2 className="text-3xl font-semibold tracking-tight">{t('bizTitle')}</h2>
                <p className="mt-3 max-w-xl opacity-85">{t('bizBody')}</p>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row md:justify-end">
                <Button asChild size="lg" className="bg-brand text-brand-foreground hover:bg-brand/90">
                  <Link href="/professionnels">{t('bizCta')}</Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="border-white/30 bg-transparent text-white hover:bg-white/10"
                >
                  <Link href="/login">{t('bizLogin')}</Link>
                </Button>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ---------------- FAQ teaser ---------------- */}
      <section className="border-t bg-card">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 lg:grid-cols-[1fr_1.4fr]">
          <SectionHeading
            eyebrow={t('faqEyebrow')}
            title={t('faqTitle')}
            subtitle={t('faqSubtitle')}
          />
          <div className="space-y-3">
            {['q1', 'q2', 'q3', 'q4'].map((q, i) => (
              <Reveal key={q} delay={i * 60}>
                <FaqItem
                  question={t(`faq.${q}.q`)}
                  answer={t(`faq.${q}.a`)}
                  open={openFaq === q}
                  onToggle={() => setOpenFaq(o => (o === q ? null : q))}
                  className="bg-background"
                />
              </Reveal>
            ))}
            <Link
              href="/aide"
              className="inline-flex items-center gap-1 text-sm font-medium text-brand"
            >
              {t('allQuestions')} <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
