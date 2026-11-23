'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { CheckCircle2, MapPin, PackageCheck, ShieldCheck, Truck } from 'lucide-react';
import { Logo } from '@/components/brand/Logo';
import { LanguageSwitch, ThemeToggle } from '@/components/app/Preferences';

export type AuthScene = 'login' | 'register';

const SCENES: Record<AuthScene, { src: string; credit: string }> = {
  // Photos: Unsplash (free licence), stored locally — see public/images/auth/CREDITS.md.
  login: { src: '/images/auth/login-warehouse.jpg', credit: 'Unsplash' },
  register: { src: '/images/auth/register-sorting.jpg', credit: 'Unsplash' },
};

/**
 * Sign-in / sign-up layout: the form on one side, a full-height photo on the
 * other with the brand promise. On phones the photo becomes the background
 * behind a translucent card.
 */
export function AuthCard({
  title,
  description,
  children,
  scene = 'login',
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  scene?: AuthScene;
}) {
  const t = useTranslations('app.authPage');
  const image = SCENES[scene];

  return (
    <div className="relative grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      {/* Phone / tablet: photo as background */}
      <div className="absolute inset-0 lg:hidden" aria-hidden="true">
        <Image src={image.src} alt="" fill priority sizes="100vw" className="object-cover" />
        <div className="absolute inset-0 bg-gradient-to-b from-primary/80 via-primary/60 to-background" />
      </div>

      {/* Form column */}
      <div className="relative flex flex-col">
        <header className="flex items-center justify-between px-5 py-4 sm:px-8">
          <Link
            href="/"
            className="rounded-lg bg-card/90 px-2 py-1 backdrop-blur lg:bg-transparent lg:p-0"
          >
            <Logo />
          </Link>
          <div className="flex gap-1 rounded-lg bg-card/90 backdrop-blur lg:bg-transparent">
            <LanguageSwitch />
            <ThemeToggle />
          </div>
        </header>
        <main className="flex flex-1 items-center justify-center px-4 pb-10 pt-4 sm:px-8">
          <div className="ht-fade-up w-full max-w-md space-y-6 rounded-2xl border bg-card/95 p-6 shadow-2xl backdrop-blur-md sm:p-8 lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none lg:backdrop-blur-none">
            <div className="space-y-1.5">
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
              {description && <p className="text-sm text-muted-foreground">{description}</p>}
            </div>
            {children}
          </div>
        </main>
        <footer className="relative hidden px-8 pb-6 text-xs text-muted-foreground lg:flex lg:justify-between">
          <span>© {new Date().getFullYear()} HexaTrace</span>
          <span className="flex gap-4">
            <Link href="/privacy" className="hover:text-foreground">
              {t('privacy')}
            </Link>
            <Link href="/terms" className="hover:text-foreground">
              {t('terms')}
            </Link>
            <Link href="/aide" className="hover:text-foreground">
              {t('help')}
            </Link>
          </span>
        </footer>
      </div>

      {/* Desktop: photo panel */}
      <aside className="relative hidden overflow-hidden lg:block">
        <Image
          src={image.src}
          alt=""
          fill
          priority
          sizes="55vw"
          className="ht-kenburns object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[hsl(214_60%_8%)] via-[hsl(214_52%_14%/0.55)] to-[hsl(214_52%_18%/0.15)]" />
        <div className="ht-blob absolute -right-24 top-10 h-80 w-80 rounded-full bg-brand/30 blur-3xl" />

        {/* Floating tracking card */}
        <div className="ht-float absolute right-10 top-14 w-72 rounded-2xl border border-white/15 bg-white/10 p-4 text-white shadow-2xl backdrop-blur-md">
          <p className="font-code text-xs opacity-80">HXT-26-7KQ4M9TZ-R</p>
          <ol className="mt-3 space-y-3 text-sm">
            {(
              [
                [PackageCheck, 'stepCreated', true],
                [Truck, 'stepOut', true],
                [MapPin, 'stepDelivered', false],
              ] as const
            ).map(([Icon, key, done], i) => (
              <li
                key={key}
                className="flex items-center gap-3"
                style={{ animationDelay: `${300 + i * 250}ms` }}
              >
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-full ${done ? 'bg-brand text-brand-foreground' : 'border border-white/40 text-white/80'}`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className={done ? '' : 'opacity-75'}>{t(key)}</span>
                {done && <CheckCircle2 className="ml-auto h-4 w-4 text-brand" />}
              </li>
            ))}
          </ol>
        </div>

        <div className="absolute inset-x-0 bottom-0 p-10 text-white xl:p-14">
          <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs backdrop-blur">
            <ShieldCheck className="h-3.5 w-3.5 text-brand" /> {t(`${scene}.badge`)}
          </p>
          <h2 className="max-w-lg text-3xl font-semibold leading-tight tracking-tight xl:text-4xl">
            {t(`${scene}.headline`)}
          </h2>
          <ul className="mt-6 grid max-w-lg gap-3 text-sm text-white/85">
            {[1, 2, 3].map(n => (
              <li key={n} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand" />{' '}
                {t(`${scene}.point${n}`)}
              </li>
            ))}
          </ul>
          <p className="mt-8 text-[11px] text-white/50">
            {t('photoCredit', { source: image.credit })}
          </p>
        </div>
      </aside>
    </div>
  );
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="ht-fade-up rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
    >
      {message}
    </p>
  );
}

/** "— or —" separator. */
export function AuthDivider({ label }: { label: string }) {
  return (
    <div className="relative py-1 text-center text-xs uppercase tracking-wider text-muted-foreground">
      <span className="absolute inset-x-0 top-1/2 h-px bg-border" aria-hidden="true" />
      <span className="relative rounded bg-card px-3 lg:bg-background">{label}</span>
    </div>
  );
}
