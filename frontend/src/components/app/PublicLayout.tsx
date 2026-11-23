'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import {
  Calculator,
  CalendarClock,
  ChevronDown,
  MapPin,
  Menu,
  PackagePlus,
  PackageSearch,
  Globe,
  UserRound,
  X,
} from 'lucide-react';
import { Logo } from '@/components/brand/Logo';
import { LanguageSwitch, ThemeToggle } from '@/components/app/Preferences';
import { Button } from '@/components/ui/button';
import { brand, brandTagline } from '@/config/brand';
import { useAuthStore } from '@/stores/auth.store';
import { homePathFor } from '@/lib/logistics/access';
import { cn } from '@/lib/utils';
import { openConsent } from '@/lib/consent';

type Item = { href: string; key: string; icon: React.ComponentType<{ className?: string }> };
type Group = { key: string; href: string; items?: Item[] };

const NAV: Group[] = [
  {
    key: 'send',
    href: '/envoyer',
    items: [
      { href: '/envoyer', key: 'sendQuote', icon: Calculator },
      { href: '/envoyer?step=book', key: 'sendBook', icon: PackagePlus },
      { href: '/points-relais', key: 'sendPoints', icon: MapPin },
    ],
  },
  {
    key: 'receive',
    href: '/recevoir',
    items: [
      { href: '/track', key: 'receiveTrack', icon: PackageSearch },
      { href: '/recevoir', key: 'receiveManage', icon: CalendarClock },
      { href: '/points-relais', key: 'receivePoints', icon: MapPin },
    ],
  },
  { key: 'track', href: '/track' },
  { key: 'business', href: '/professionnels' },
  { key: 'help', href: '/aide' },
];

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations('app.site');
  const tConsent = useTranslations('app.consent');
  const locale = useLocale();
  const pathname = usePathname();
  const { user } = useAuthStore();
  const [open, setOpen] = useState(false);

  const account = user ? (
    <Button asChild size="sm">
      <Link href={homePathFor(user)}>
        <UserRound /> {t('mySpace')}
      </Link>
    </Button>
  ) : (
    <>
      <Button asChild variant="ghost" size="sm">
        <Link href="/login">{t('signIn')}</Link>
      </Button>
      <Button asChild size="sm">
        <Link href="/register">{t('createAccount')}</Link>
      </Button>
    </>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b bg-card/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4">
          <Link href="/" aria-label={brand.name} className="shrink-0">
            <Logo />
          </Link>
          <nav className="hidden flex-1 items-center gap-1 lg:flex" aria-label={t('mainNav')}>
            {NAV.map(group =>
              group.items ? (
                <div key={group.key} className="group relative">
                  <Link
                    href={group.href}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-muted',
                      pathname.startsWith(group.href) && 'text-brand'
                    )}
                  >
                    {t(`nav.${group.key}`)}
                    <ChevronDown className="h-3.5 w-3.5 transition-transform group-hover:rotate-180" />
                  </Link>
                  <div className="invisible absolute left-0 top-full w-72 translate-y-2 pt-2 opacity-0 transition-all duration-200 group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:visible group-hover:translate-y-0 group-hover:opacity-100">
                    <div className="rounded-xl border bg-card p-2 shadow-xl">
                      {group.items.map(item => {
                        const Icon = item.icon;
                        return (
                          <Link
                            key={item.key}
                            href={item.href}
                            className="flex items-start gap-3 rounded-lg p-3 transition-colors hover:bg-muted"
                          >
                            <span className="mt-0.5 rounded-md bg-accent p-1.5 text-accent-foreground">
                              <Icon className="h-4 w-4" />
                            </span>
                            <span>
                              <span className="block text-sm font-medium">
                                {t(`nav.${item.key}`)}
                              </span>
                              <span className="block text-xs text-muted-foreground">
                                {t(`nav.${item.key}Hint`)}
                              </span>
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <Link
                  key={group.key}
                  href={group.href}
                  className={cn(
                    'rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-muted',
                    pathname.startsWith(group.href) && 'text-brand'
                  )}
                >
                  {t(`nav.${group.key}`)}
                </Link>
              )
            )}
          </nav>
          <div className="ml-auto hidden items-center gap-1 lg:flex">
            <LanguageSwitch />
            <ThemeToggle />
            {account}
          </div>
          <button
            className="ml-auto rounded-md p-2 lg:hidden"
            onClick={() => setOpen(true)}
            aria-label={t('openMenu')}
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </header>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="ht-fade-up absolute inset-y-0 right-0 flex w-80 max-w-[85vw] flex-col gap-1 overflow-y-auto bg-card p-4 shadow-xl">
            <div className="mb-2 flex items-center justify-between">
              <Logo />
              <button
                className="rounded-md p-2"
                onClick={() => setOpen(false)}
                aria-label={t('closeMenu')}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {NAV.map(group => (
              <div key={group.key} className="border-b py-2">
                <Link
                  href={group.href}
                  onClick={() => setOpen(false)}
                  className="block py-1.5 font-medium"
                >
                  {t(`nav.${group.key}`)}
                </Link>
                {group.items?.map(item => (
                  <Link
                    key={item.key}
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className="block py-1.5 pl-3 text-sm text-muted-foreground"
                  >
                    {t(`nav.${item.key}`)}
                  </Link>
                ))}
              </div>
            ))}
            <div className="mt-3 flex flex-col gap-2">{account}</div>
            <div className="mt-2 flex gap-1">
              <LanguageSwitch />
              <ThemeToggle />
            </div>
          </div>
        </div>
      )}

      <main className="flex-1">{children}</main>

      <footer className="border-t bg-card">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <Logo />
            <p className="mt-3 max-w-sm text-sm text-muted-foreground">{brandTagline(locale)}</p>
            <p className="mt-4 text-sm text-muted-foreground">{t('footerAbout')}</p>
          </div>
          {[
            {
              title: 'footerParticuliers',
              links: [
                ['/envoyer', 'nav.sendQuote'],
                ['/track', 'nav.receiveTrack'],
                ['/recevoir', 'nav.receiveManage'],
                ['/points-relais', 'nav.sendPoints'],
              ],
            },
            {
              title: 'footerBusiness',
              links: [
                ['/professionnels', 'nav.business'],
                ['/professionnels#contact', 'footerOpenAccount'],
                ['/login', 'signIn'],
              ],
            },
            {
              title: 'footerHelp',
              links: [
                ['/aide', 'nav.help'],
                ['/aide#contact', 'footerContact'],
                ['/aide#reclamation', 'footerClaim'],
                ['/privacy', 'privacy'],
                ['/terms', 'terms'],
              ],
            },
          ].map(col => (
            <div key={col.title}>
              <p className="mb-3 text-sm font-semibold">{t(col.title)}</p>
              <ul className="space-y-2 text-sm text-muted-foreground">
                {col.links.map(([href, key]) => (
                  <li key={href + key}>
                    <Link href={href} className="transition-colors hover:text-foreground">
                      {t(key)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="border-t">
          <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-4 text-xs text-muted-foreground sm:flex-row sm:justify-between">
            <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                © {new Date().getFullYear()} {brand.name}
              </span>
              <button
                type="button"
                onClick={openConsent}
                className="underline-offset-2 transition-colors hover:text-foreground hover:underline"
              >
                {tConsent('manage')}
              </button>
            </span>
            <span className="inline-flex items-center gap-2">
              <Globe className="h-3.5 w-3.5" /> {t('footerCountries')}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
