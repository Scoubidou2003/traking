'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ArrowRight, Calculator, HelpCircle, Home, MapPin } from 'lucide-react';
import { PublicLayout } from '@/components/app/PublicLayout';
import { TrackingSearch } from '@/components/app/TrackingSearch';
import { Button } from '@/components/ui/button';

/** The site's 404: a parcel that lost its way, then the usual ways forward. */
export function PublicNotFound() {
  const t = useTranslations('app.notFound');
  const links = [
    { href: '/envoyer', icon: Calculator, key: 'linkSend' },
    { href: '/points-relais', icon: MapPin, key: 'linkPoints' },
    { href: '/aide', icon: HelpCircle, key: 'linkHelp' },
  ] as const;

  return (
    <PublicLayout>
      <section className="relative overflow-hidden border-b bg-gradient-to-b from-card to-background">
        <div className="ht-blob pointer-events-none absolute -left-32 top-10 h-72 w-72 rounded-full bg-brand/20 blur-3xl" />
        <div className="ht-blob pointer-events-none absolute -right-24 bottom-0 h-80 w-80 rounded-full bg-primary/10 blur-3xl" />

        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 lg:grid-cols-[1fr_1.05fr] lg:py-24">
          <div className="ht-fade-up order-2 space-y-6 text-center lg:order-1 lg:text-left">
            <p className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
              <span className="h-2 w-2 rounded-full bg-warning" /> {t('code')}
            </p>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
              {t('titleStart')} <span className="ht-gradient-text">{t('titleEnd')}</span>
            </h1>
            <p className="mx-auto max-w-md text-lg text-muted-foreground lg:mx-0">{t('body')}</p>

            <div className="mx-auto max-w-lg rounded-2xl border bg-card p-4 text-left shadow-lg lg:mx-0">
              <p className="mb-2 text-sm font-medium">{t('trackPrompt')}</p>
              <TrackingSearch />
            </div>

            <Button asChild size="lg">
              <Link href="/">
                <Home className="mr-2 h-4 w-4" /> {t('home')}
              </Link>
            </Button>
          </div>

          <LostParcel className="ht-fade-up order-1 mx-auto w-full max-w-md lg:order-2" />
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-12">
        <p className="mb-4 text-center text-sm font-medium text-muted-foreground lg:text-left">
          {t('elsewhere')}
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          {links.map(({ href, icon: Icon, key }) => (
            <Link
              key={href}
              href={href}
              className="group flex items-center gap-4 rounded-2xl border bg-card p-5 transition-all hover:-translate-y-0.5 hover:border-brand/50 hover:shadow-md"
            >
              <span className="rounded-xl bg-accent p-3 text-accent-foreground">
                <Icon className="h-5 w-5" />
              </span>
              <span className="flex-1">
                <span className="block font-medium">{t(`${key}.title`)}</span>
                <span className="block text-sm text-muted-foreground">{t(`${key}.body`)}</span>
              </span>
              <ArrowRight className="h-4 w-4 text-brand transition-transform group-hover:translate-x-1" />
            </Link>
          ))}
        </div>
      </section>
    </PublicLayout>
  );
}

/**
 * A route that starts at a pin and wanders off, ending on a parcel with a
 * question mark. Colours follow the theme (currentColor / CSS variables).
 */
function LostParcel({ className }: { className?: string }) {
  return (
    <div className={className} aria-hidden="true">
      <svg viewBox="0 0 420 340" className="h-auto w-full">
        <defs>
          {/* The map grid fades out towards the edges. */}
          <radialGradient id="nf-fade" cx="50%" cy="50%" r="55%">
            <stop offset="55%" stopColor="white" />
            <stop offset="100%" stopColor="black" />
          </radialGradient>
          <mask id="nf-grid-mask">
            <rect width="420" height="340" fill="url(#nf-fade)" />
          </mask>
        </defs>
        {/* Map grid */}
        <g className="text-border" stroke="currentColor" strokeWidth="1" mask="url(#nf-grid-mask)">
          {Array.from({ length: 8 }, (_, i) => (
            <line key={`h${i}`} x1="10" x2="410" y1={30 + i * 40} y2={30 + i * 40} />
          ))}
          {Array.from({ length: 11 }, (_, i) => (
            <line key={`v${i}`} y1="10" y2="330" x1={10 + i * 40} x2={10 + i * 40} />
          ))}
        </g>

        {/* The route: confident at first, then lost */}
        <path
          d="M70 270 C 120 260, 130 200, 180 205 S 250 250, 270 190 S 220 110, 280 95 S 360 140, 330 180"
          fill="none"
          stroke="var(--brand-accent)"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray="2 14"
        />

        {/* Departure pin */}
        <g transform="translate(70 270)">
          <circle r="22" fill="var(--brand-accent)" opacity="0.15">
            <animate attributeName="r" values="14;26;14" dur="2.4s" repeatCount="indefinite" />
          </circle>
          <circle r="9" fill="var(--brand-accent)" />
          <circle r="4" fill="white" />
        </g>

        {/* Question marks where the route gave up */}
        <g className="fill-muted-foreground" fontFamily="inherit" fontWeight="700">
          <text x="350" y="215" fontSize="26" opacity="0.5">
            ?
          </text>
          <text x="300" y="70" fontSize="18" opacity="0.35">
            ?
          </text>
        </g>

        {/* The parcel, floating */}
        <g className="ht-float" style={{ transformOrigin: '210px 120px' }}>
          <ellipse cx="200" cy="168" rx="48" ry="8" className="fill-foreground" opacity="0.08" />
          <g transform="translate(150 50)">
            {/* top */}
            <path d="M50 0 L100 22 L50 44 L0 22 Z" fill="hsl(32 62% 70%)" />
            {/* left side */}
            <path d="M0 22 L50 44 L50 104 L0 82 Z" fill="hsl(30 50% 56%)" />
            {/* right side */}
            <path d="M100 22 L50 44 L50 104 L100 82 Z" fill="hsl(30 55% 63%)" />
            {/* tape */}
            <path d="M25 11 L75 33 L75 41 L25 19 Z" fill="hsl(40 70% 85%)" opacity="0.9" />
            {/* label */}
            <path d="M60 58 L88 46 L88 66 L60 78 Z" fill="white" opacity="0.92" />
            <text
              x="69"
              y="70"
              fontSize="18"
              fontWeight="800"
              fill="var(--brand-accent)"
              transform="skewY(-23) translate(0 30)"
            >
              ?
            </text>
          </g>
        </g>
      </svg>
    </div>
  );
}
